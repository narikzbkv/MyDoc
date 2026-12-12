import { MyDocError } from './mydoc';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Handler = (req: Request, params: Record<string, string>) => Promise<unknown>;

/** Единый формат ответа BFF: { ok, data } | { ok:false, error }. */
export function handler(fn: Handler) {
  return async (req: Request, params: Record<string, string> = {}) => {
    try {
      const data = await fn(req, params ?? {});
      return Response.json({ ok: true, data });
    } catch (e) {
      let status = 500;
      let message = 'Внутренняя ошибка сервера';
      if (e instanceof HttpError) {
        status = e.status;
        message = e.message;
      } else if (e instanceof MyDocError) {
        status = e.status === 401 ? 502 : e.status >= 400 && e.status < 600 ? e.status : 502;
        message = e.message;
      } else {
        console.error('[api] unexpected error', e);
      }
      return Response.json({ ok: false, error: message }, { status });
    }
  };
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Некорректное тело запроса');
  }
}

export function query(req: Request) {
  return new URL(req.url).searchParams;
}

export function intParam(v: string | null | undefined, name: string): number {
  const n = Number(v);
  if (!v || !Number.isInteger(n) || n <= 0) throw new HttpError(400, `Параметр ${name} обязателен`);
  return n;
}
