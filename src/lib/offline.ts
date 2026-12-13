import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Офлайн-режим:
 *  • последние ответы сервера сохраняются на устройстве (по пользователю) — медкарта, записи, расписание,
 *    шаблоны и т.д. открываются без интернета;
 *  • изменения без сети (протокол, сообщение, анкета) ставятся в очередь и отправляются при появлении связи.
 * Данные доступны только после ввода кода/Face ID и удаляются при выходе из аккаунта.
 */

let ns = 'anon';
export const setCacheNamespace = (key: string | null) => {
  ns = key ?? 'anon';
};

/* ---------- состояние сети ---------- */

let online = true;
let lastSync: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setOnline(v: boolean) {
  if (v) lastSync = Date.now();
  if (online === v) return;
  online = v;
  emit();
}
export function useNetwork() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => online,
    () => true,
  );
}
export const lastSyncAt = () => lastSync;

/* ---------- кэш GET-ответов ---------- */

const cacheKey = (path: string) => `c:${ns}:${path}`;

export async function writeCache(path: string, data: unknown) {
  try {
    await AsyncStorage.setItem(cacheKey(path), JSON.stringify({ at: Date.now(), data }));
  } catch {
    // переполнение хранилища не должно ломать работу
  }
}

export async function readCache<T>(path: string): Promise<{ at: number; data: T } | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(path));
    return raw ? (JSON.parse(raw) as { at: number; data: T }) : null;
  } catch {
    return null;
  }
}

export async function clearOffline(key: string | null = ns) {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(`c:${key}:`) || k === `outbox:${key}` || k.startsWith('draft:')));
}

/* ---------- очередь отправки ---------- */

export interface OutboxItem { id: string; path: string; method: string; body: unknown; label: string; at: number }
const outboxKey = () => `outbox:${ns}`;
const outboxListeners = new Set<() => void>();
let outboxCount = 0;

export async function readOutbox(): Promise<OutboxItem[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(outboxKey())) ?? '[]') as OutboxItem[];
  } catch {
    return [];
  }
}
async function saveOutbox(items: OutboxItem[]) {
  await AsyncStorage.setItem(outboxKey(), JSON.stringify(items));
  outboxCount = items.length;
  outboxListeners.forEach((l) => l());
}
export async function enqueue(item: Omit<OutboxItem, 'id' | 'at'>) {
  const items = await readOutbox();
  items.push({ ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now() });
  await saveOutbox(items);
}
export function useOutboxCount() {
  return useSyncExternalStore(
    (l) => {
      outboxListeners.add(l);
      return () => outboxListeners.delete(l);
    },
    () => outboxCount,
    () => 0,
  );
}
export async function refreshOutboxCount() {
  outboxCount = (await readOutbox()).length;
  outboxListeners.forEach((l) => l());
}

let flushing = false;
/** Отправка очереди: send возвращает true, если элемент обработан (отправлен или отклонён сервером). */
export async function flushOutbox(send: (i: OutboxItem) => Promise<boolean>) {
  if (flushing) return;
  flushing = true;
  try {
    const items = await readOutbox();
    const left: OutboxItem[] = [];
    for (const i of items) {
      if (!(await send(i))) left.push(i);
    }
    if (left.length !== items.length) await saveOutbox(left);
  } finally {
    flushing = false;
  }
}

/** Ответ api() для запроса, поставленного в очередь. */
export interface Queued { queued: true }
export const isQueued = (v: unknown): v is Queued => Boolean(v && typeof v === 'object' && (v as Queued).queued === true);

/* ---------- черновики форм ---------- */

export async function saveDraft(key: string, data: unknown) {
  await AsyncStorage.setItem(`draft:${key}`, JSON.stringify(data));
}
export async function loadDraft<T>(key: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(`draft:${key}`);
  return raw ? (JSON.parse(raw) as T) : null;
}
export async function dropDraft(key: string) {
  await AsyncStorage.removeItem(`draft:${key}`);
}
