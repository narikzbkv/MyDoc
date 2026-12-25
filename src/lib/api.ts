import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getLang, tr } from './i18n';
import { enqueue, flushOutbox, readCache, setOnline, writeCache } from './offline';

/**
 * Базовый адрес BFF. В разработке API-роуты обслуживает тот же dev-сервер Expo (в т.ч. через --tunnel),
 * поэтому адрес берётся из hostUri манифеста. Для отдельного деплоя — EXPO_PUBLIC_API_URL.
 */
function resolveBase(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  if (Platform.OS === 'web') return '';
  const host = Constants.expoConfig?.hostUri;
  if (host) {
    // Туннели Expo (exp.direct, *.on.expo.app) и прочие публичные хосты — только https; LAN-адрес с портом — http.
    const secure = /exp\.direct|expo\.app|ngrok|trycloudflare/.test(host) || !/:\d+$/.test(host.replace(/\/$/, ""));
    return `${secure ? 'https' : 'http'}://${host.replace(/\/$/, '')}`;
  }
  return '';
}

export const API_BASE = resolveBase();

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export const setToken = (t: string | null) => {
  token = t;
};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

/** Запросы, которые нельзя кэшировать или ставить в очередь (вход, счётчики, текст диктовки врача). */
const NO_CACHE = /^\/(auth|health|ai\/transcribe)|count=1/;

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean; queue?: string } = {},
): Promise<T> {
  const method = opts.method ?? 'GET';
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'Accept-Language': getLang(),
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token && opts.auth !== false ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    setOnline(false);
    // Нет сети: GET — из сохранённых данных, изменения — в очередь отправки.
    if (method === 'GET' && !NO_CACHE.test(path)) {
      const c = await readCache<T>(path);
      if (c) return c.data;
    }
    if (opts.queue && method !== 'GET') {
      await enqueue({ path, method, body: opts.body, label: opts.queue });
      return { queued: true } as T;
    }
    throw new ApiError(tr('Нет соединения с сервером. Проверьте интернет и повторите.'), 0);
  }
  setOnline(true);
  let json: { ok: boolean; data?: T; error?: string };
  try {
    json = await res.json();
  } catch {
    throw new ApiError(`${tr('Сервер ответил с ошибкой')} (${res.status})`, res.status);
  }
  if (res.status === 401 && opts.auth !== false) onUnauthorized?.();
  if (!res.ok || !json.ok) throw new ApiError(tr(json.error || 'Ошибка запроса'), res.status);
  if (method === 'GET' && !NO_CACHE.test(path)) void writeCache(path, json.data);
  return json.data as T;
}

/** Отправка файла (multipart): голосовые записи для распознавания. */
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Accept-Language': getLang(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: form,
    });
  } catch {
    setOnline(false);
    throw new ApiError(tr('Нет соединения с сервером. Проверьте интернет и повторите.'), 0);
  }
  setOnline(true);
  const json = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; data?: T; error?: string };
  if (res.status === 401) onUnauthorized?.();
  if (!res.ok || !json.ok) throw new ApiError(tr(json.error || 'Ошибка запроса'), res.status);
  return json.data as T;
}

/** Отправка очереди изменений, накопленных без сети. */
export function syncOutbox() {
  return flushOutbox(async (i) => {
    try {
      await api(i.path, { method: i.method, body: i.body });
      return true;
    } catch (e) {
      // нет сети — оставляем в очереди; ошибка сервера — снимаем, чтобы не зациклиться
      return (e as ApiError).status !== 0;
    }
  });
}
