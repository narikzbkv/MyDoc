import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api, setToken, setUnauthorizedHandler, syncOutbox } from './api';
import { clearOffline, readCache, refreshOutboxCount, setCacheNamespace } from './offline';
import { storage } from './storage';
import type { Clinic, LoginResult, Role, User } from './types';

interface AuthState {
  ready: boolean;
  user: User | null;
  role: Role | null;
  /** Выбранная клиника — отдельно для каждой роли, данные разных клиник не смешиваются. */
  clinicId: Record<Role, number | null>;
  otherRoleAvailable: Role | null;
  applyLogin: (r: LoginResult, role: Role) => Promise<void>;
  switchRole: (role: Role) => Promise<void>;
  selectClinic: (role: Role, id: number) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [clinicId, setClinicId] = useState<Record<Role, number | null>>({ patient: null, doctor: null });
  const [otherRoleAvailable, setOther] = useState<Role | null>(null);

  const logout = useCallback(async () => {
    await clearOffline().catch(() => undefined);
    setCacheNamespace(null);
    setToken(null);
    setUser(null);
    setRole(null);
    setOther(null);
    setClinicId({ patient: null, doctor: null });
    await storage.remove('session');
    await storage.remove('clinic');
    memo.clear();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void logout();
    });
    (async () => {
      try {
        const savedClinic = await storage.get('clinic');
        if (savedClinic) setClinicId((c) => ({ ...c, ...(JSON.parse(savedClinic) as Record<Role, number | null>) }));
        const raw = await storage.get('session');
        if (raw) {
          const saved = JSON.parse(raw) as { token: string; role: Role; ns?: string };
          setToken(saved.token);
          if (saved.ns) setCacheNamespace(saved.ns);
          // /me кэшируется — без сети вход по сохранённой сессии всё равно работает.
          const me = await api<User>('/me');
          if (!saved.ns) setCacheNamespace(me.phone);
          void refreshOutboxCount();
          setUser(me);
          setRole(me.roles.includes(saved.role) ? saved.role : me.roles[0]);
        }
      } catch {
        // сессия недействительна или нет сети — покажем экран входа
        setToken(null);
      } finally {
        setReady(true);
      }
    })();
  }, [logout]);

  const applyLogin = useCallback(async (r: LoginResult, nextRole: Role) => {
    setToken(r.token);
    setUser(r.user);
    setRole(nextRole);
    setOther(r.otherRoleAvailable);
    setCacheNamespace(r.user.phone);
    await storage.set('session', JSON.stringify({ token: r.token, role: nextRole, ns: r.user.phone }));
  }, []);

  // Отправка изменений, накопленных без сети: при старте и каждые 20 секунд.
  useEffect(() => {
    if (!user) return;
    void syncOutbox();
    const t = setInterval(() => void syncOutbox(), 20_000);
    return () => clearInterval(t);
  }, [user]);

  const switchRole = useCallback(
    async (next: Role) => {
      if (!user?.roles.includes(next)) return;
      // Сервер перевыпускает сессию с активной ролью — данные другой роли станут недоступны.
      const r = await api<{ token: string }>('/auth/switch', { method: 'POST', body: { role: next } });
      setToken(r.token);
      setRole(next);
      const raw = await storage.get('session');
      await storage.set('session', JSON.stringify({ ...(raw ? JSON.parse(raw) : {}), token: r.token, role: next }));
    },
    [user],
  );

  /** Единый выбор филиала для всего приложения (запоминается между запусками). */
  const selectClinic = useCallback((r: Role, id: number) => {
    setClinicId((c) => {
      const next = { ...c, [r]: id };
      void storage.set('clinic', JSON.stringify(next));
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ ready, user, role, clinicId, otherRoleAvailable, applyLogin, switchRole, selectClinic, logout }),
    [ready, user, role, clinicId, otherRoleAvailable, applyLogin, switchRole, selectClinic, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** Клиники текущей роли + выбранная клиника (по умолчанию — первая, где есть данные). */
export function useClinics(r: Role) {
  const { clinicId, selectClinic } = useAuth();
  const q = useApi<Clinic[]>(`/clinics?role=${r}`);
  const list = q.data ?? [];
  const selected = list.find((c) => c.id === clinicId[r]) ?? list.find((c) => c.hasRecords) ?? list[0] ?? null;
  return { ...q, list, selected, select: (id: number) => selectClinic(r, id) };
}

/* ---------- простой хук загрузки данных ---------- */

/** Кэш последних ответов в памяти: при переходе между экранами данные показываются сразу, а обновляются тихо. */
const memo = new Map<string, unknown>();
export function clearApiCache() {
  memo.clear();
}

export function useApi<T>(path: string | null, opts: { refetchOnFocus?: boolean } = {}) {
  const [data, setData] = useState<T | null>(() => (path ? ((memo.get(path) as T) ?? null) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path) && !(path && memo.has(path)));
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
      if (!path) return;
      const id = ++seq.current;
      const cached = memo.get(path) as T | undefined;
      if (mode === 'initial' && cached !== undefined) {
        setData(cached);
        mode = 'silent';
      } else if (mode === 'initial') {
        // Сохранённые на устройстве данные показываем сразу, пока идёт запрос.
        const disk = await readCache<T>(path);
        if (disk && id === seq.current) {
          setData(disk.data);
          setLoading(false);
          mode = 'silent';
        }
      }
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      try {
        const d = await api<T>(path);
        memo.set(path, d);
        if (id === seq.current) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (id === seq.current) setError((e as Error).message);
      } finally {
        if (id === seq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- загрузка данных при смене адреса
    void load('initial');
  }, [load]);

  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      if (opts.refetchOnFocus) void load('silent');
    }, [load, opts.refetchOnFocus]),
  );

  return { data, error, loading, refreshing, reload: () => load('initial'), refresh: () => load('refresh') };
}
