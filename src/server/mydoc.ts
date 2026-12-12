import { config } from './config';

/**
 * Клиент существующего REST API MyDoc (https://api.my-doc.kz/api).
 * - токен подписчика хранится только на сервере;
 * - все запросы идут через очередь (лимит API: 1 запрос / 2 с);
 * - GET-ответы справочников кэшируются, одинаковые параллельные GET объединяются.
 */

export interface Envelope<T> {
  IsSuccess: boolean;
  Error: string | null;
  Data: T;
  Pagination?: {
    TotalCount?: number;
    Page?: number;
    Limit?: number;
    TotalPages?: number;
    NextCursor?: string | null;
    HasMore?: boolean;
  } | null;
}

export class MyDocError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined | null>;

interface State {
  last: number;
  chain: Promise<unknown>;
  cache: Map<string, { exp: number; value: Envelope<unknown> }>;
  inflight: Map<string, Promise<Envelope<unknown>>>;
}

const g = globalThis as unknown as { __mydocState?: State };
const state: State = (g.__mydocState ??= {
  last: 0,
  chain: Promise.resolve(),
  cache: new Map(),
  inflight: new Map(),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function schedule<T>(fn: () => Promise<T>): Promise<T> {
  const run = state.chain.then(async () => {
    const wait = state.last + config.minIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      return await fn();
    } finally {
      state.last = Date.now();
    }
  });
  state.chain = run.catch(() => undefined);
  return run;
}

function buildUrl(path: string, q?: Query) {
  const url = new URL(config.apiBase.replace(/\/$/, '') + path);
  if (q) {
    for (const [k, v] of Object.entries(q)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

async function raw<T>(method: string, path: string, q?: Query, body?: unknown): Promise<Envelope<T>> {
  if (!config.apiToken) throw new MyDocError('Не задан токен MyDoc API (MYDOC_API_TOKEN)', 500);
  let res: Response;
  try {
    res = await fetch(buildUrl(path, q), {
      method,
      headers: {
        Authorization: config.apiToken,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new MyDocError('Сервер MyDoc недоступен. Повторите попытку позже.', 503);
  }
  const text = await res.text();
  let json: Envelope<T>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new MyDocError(`Некорректный ответ MyDoc (HTTP ${res.status})`, 502);
  }
  if (res.status === 401) throw new MyDocError('MyDoc отклонил токен доступа', 401);
  if (res.status === 403) throw new MyDocError(json.Error || 'Нет доступа к данным MyDoc', 403);
  if (res.status === 429) throw new MyDocError('Превышен лимит запросов MyDoc', 429);
  if (res.status >= 500) throw new MyDocError(json.Error || 'Ошибка сервера MyDoc', 502);
  // 200/404 с IsSuccess=false — штатный ответ «не найдено/ошибка валидации», отдаём вызывающему.
  return json;
}

export async function apiGet<T>(path: string, q?: Query, ttlMs = 0): Promise<Envelope<T>> {
  const key = buildUrl(path, q);
  const hit = state.cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.value as Envelope<T>;
  const pending = state.inflight.get(key);
  if (pending) return pending as Promise<Envelope<T>>;

  const p = (async () => {
    let attempt = 0;
    for (;;) {
      try {
        const v = await schedule(() => raw<T>('GET', path, q));
        if (ttlMs > 0 && v.IsSuccess) state.cache.set(key, { exp: Date.now() + ttlMs, value: v });
        return v;
      } catch (e) {
        const retriable = e instanceof MyDocError && [429, 502, 503].includes(e.status);
        if (!retriable || attempt++ >= 1) throw e;
      }
    }
  })();
  state.inflight.set(key, p);
  try {
    return await p;
  } finally {
    state.inflight.delete(key);
  }
}

/** Изменяющие запросы не повторяются автоматически (защита от дублей). */
export function apiSend<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, q?: Query) {
  return schedule(() => raw<T>(method, path, q, body));
}

export function invalidate(pathPrefix: string) {
  const prefix = buildUrl(pathPrefix).split('?')[0];
  for (const key of state.cache.keys()) if (key.startsWith(prefix)) state.cache.delete(key);
}

/** Список (Data[]); «не найдено» → []. */
export async function getList<T>(path: string, q?: Query, ttlMs = 0): Promise<T[]> {
  const r = await apiGet<T[]>(path, q, ttlMs);
  return r.IsSuccess && Array.isArray(r.Data) ? r.Data : [];
}

/** Все страницы офсетной пагинации. */
export async function getAllPages<T>(path: string, q: Query = {}, ttlMs = 0, maxPages = 10): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const r = await apiGet<T[]>(path, { ...q, page, limit: 100 }, ttlMs);
    if (!r.IsSuccess || !Array.isArray(r.Data)) break;
    out.push(...r.Data);
    const total = r.Pagination?.TotalPages ?? 1;
    if (page >= total) break;
  }
  return out;
}

/** Все страницы курсорной пагинации. */
export async function getAllCursor<T>(path: string, q: Query = {}, ttlMs = 0, maxPages = 5): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await apiGet<T[]>(path, { ...q, limit: 200, cursor }, ttlMs);
    if (!r.IsSuccess || !Array.isArray(r.Data)) break;
    out.push(...r.Data);
    if (!r.Pagination?.HasMore || !r.Pagination.NextCursor) break;
    cursor = r.Pagination.NextCursor;
  }
  return out;
}
