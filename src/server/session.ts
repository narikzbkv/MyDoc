import crypto from 'node:crypto';

import { config } from './config';
import { HttpError } from './http';

export type Role = 'patient' | 'doctor';

/** Подписанный (HMAC-SHA256) токен сессии. Роли попадают в токен только после проверки. */
export interface Session {
  phone: string;
  roles: Role[];
  patientIds: number[];
  patientName?: string;
  doctorId?: number;
  doctorName?: string;
  /** Руководитель / администратор клиники — доступна аналитика по всем врачам. */
  manager?: boolean;
  /** Выбранный кабинет: при двух ролях сервер пускает только к данным активной роли. */
  active?: Role;
  exp: number;
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
const sign = (data: string) => crypto.createHmac('sha256', config.sessionSecret).update(data).digest('base64url');

export function issueToken(s: Omit<Session, 'exp'>): string {
  const payload = b64(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + config.sessionTtlSec }));
  return `${payload}.${sign(payload)}`;
}

export function readSession(req: Request): Session | null {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Session;
    if (s.exp < Date.now() / 1000) return null;
    return s;
  } catch {
    return null;
  }
}

export function requireSession(req: Request, role?: Role): Session {
  const s = readSession(req);
  if (!s) throw new HttpError(401, 'Сессия истекла. Войдите снова.');
  if (role && !s.roles.includes(role)) throw new HttpError(403, 'Нет прав для этой роли');
  if (role === 'doctor' && !s.doctorId) throw new HttpError(403, 'Нет прав врача');
  if (role && s.active && s.active !== role) {
    throw new HttpError(403, role === 'doctor' ? 'Перейдите в кабинет врача' : 'Перейдите в кабинет пациента');
  }
  return s;
}

/** Объединяет роли, если пользователь уже вошёл под другой ролью с тем же телефоном. */
export function mergeSession(req: Request, next: Omit<Session, 'exp'>): Omit<Session, 'exp'> {
  const prev = readSession(req);
  if (!prev || prev.phone !== next.phone) return next;
  return {
    ...prev,
    ...next,
    roles: Array.from(new Set([...prev.roles, ...next.roles])),
    patientIds: next.patientIds.length ? next.patientIds : prev.patientIds,
    patientName: next.patientName ?? prev.patientName,
    doctorId: next.doctorId ?? prev.doctorId,
    doctorName: next.doctorName ?? prev.doctorName,
  };
}

export function normalizePhone(input: string): string {
  let d = String(input || '').replace(/\D/g, '');
  if (d.length === 10) d = '7' + d;
  if (d.length === 11 && d.startsWith('8')) d = '7' + d.slice(1);
  if (d.length !== 11) throw new HttpError(400, 'Введите номер телефона полностью: +7 XXX XXX XX XX');
  return d;
}
