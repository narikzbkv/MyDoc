import Constants from 'expo-constants';
import { Platform } from 'react-native';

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
    const secure = /exp\.direct|ngrok|trycloudflare/.test(host);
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

export async function api<T>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token && opts.auth !== false ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError('Нет соединения с сервером. Проверьте интернет и повторите.', 0);
  }
  let json: { ok: boolean; data?: T; error?: string };
  try {
    json = await res.json();
  } catch {
    throw new ApiError(`Сервер ответил с ошибкой (${res.status})`, res.status);
  }
  if (res.status === 401 && opts.auth !== false) onUnauthorized?.();
  if (!res.ok || !json.ok) throw new ApiError(json.error || 'Ошибка запроса', res.status);
  return json.data as T;
}
