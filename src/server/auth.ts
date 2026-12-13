import crypto from 'node:crypto';

import { config } from './config';
import { apiGet, bookingStaff, branches, patientsByPhone, positionsOf, users } from './directory';
import { HttpError } from './http';

/**
 * В REST API MyDoc нет методов входа. Пароль пациента проверяется через существующую
 * форму входа личного кабинета MyDoc (тот же пароль, что выдаётся при первой записи).
 */
export async function verifyPatientPassword(phone: string, password: string): Promise<boolean> {
  if (config.patientAuthMode === 'demo') return true;
  const demo = config.demoPatientLogins.get(phone);
  if (demo) {
    const a = Buffer.from(password);
    const b = Buffer.from(demo);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const body = new URLSearchParams({
    cl_prefix_value: phone.slice(0, 1),
    cl_phone: phone.slice(1),
    cl_pwd: password,
    tagform: '',
    action: 'get_auth',
  });
  let res: Response;
  try {
    res = await fetch(config.cabUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new HttpError(503, 'Сервис авторизации MyDoc недоступен. Повторите попытку позже.');
  }
  if (res.status >= 300 && res.status < 400) return true; // успешный вход — редирект в кабинет
  const html = await res.text();
  if (/Неверный логин\s*\/\s*пароль/i.test(html)) return false;
  // Ошибки нет: кабинет открылся (нет формы входа) или выдана cookie сессии.
  return !/id="authOrderForm"/.test(html) || Boolean(res.headers.get('set-cookie'));
}

/* ---------- Ограничение попыток входа ---------- */

const gl = globalThis as unknown as { __loginAttempts?: Map<string, number[]> };
const attempts = (gl.__loginAttempts ??= new Map());

export function guardAttempts(key: string) {
  const now = Date.now();
  const list = (attempts.get(key) ?? []).filter((t: number) => now - t < 10 * 60_000);
  if (list.length >= 8) throw new HttpError(429, 'Слишком много попыток входа. Попробуйте через 10 минут.');
  list.push(now);
  attempts.set(key, list);
}

export function resetAttempts(key: string) {
  attempts.delete(key);
}

export async function findPatients(phone: string) {
  const list = await patientsByPhone(phone);
  return list;
}

export async function findDoctor(phone: string) {
  const list = await users();
  return list.find((u) => String(u.username).replace(/\D/g, '') === phone) ?? null;
}

/** Клиники (филиалы), где врачу выданы права: должности в филиале + участие в онлайн-записи филиала. */
export async function doctorBranchIds(doctorId: number): Promise<number[]> {
  const ids = new Set((await positionsOf(doctorId)).map((p) => p.branchId));
  for (const b of await branches()) {
    if (ids.has(b.id)) continue;
    const staff = await bookingStaff(b.id);
    if (staff.some((s) => s.id === doctorId)) {
      ids.add(b.id);
      continue;
    }
    // Сотрудники журнала записи филиала (в т.ч. администратор) — из сводки отзывов.
    const comp = await apiGet<{ id: number }[]>('/compilereviews', { branch_id: b.id }, 10 * 60_000);
    if ((comp.Data ?? []).some((s) => s.id === doctorId)) ids.add(b.id);
  }
  return Array.from(ids);
}

/** Руководитель/администратор клиники: по должности в MyDoc или как директор филиала. */
export async function isManager(doctorId: number, fullname: string): Promise<boolean> {
  const re = /администр|руковод|директор|управля|главн/i;
  if (re.test(fullname)) return true;
  if ((await positionsOf(doctorId)).some((p) => re.test(p.name))) return true;
  const comp = await apiGet<{ id: number; position: string }[]>('/compilereviews', { branch_id: (await branches())[0]?.id ?? 0 }, 10 * 60_000);
  if ((comp.Data ?? []).some((s) => s.id === doctorId && re.test(s.position))) return true;
  return (await branches()).some((b) => b.director && b.director.trim() === fullname.trim());
}

/* ---------- Одноразовый код врача ---------- */

interface OtpEntry { code: string; exp: number; attempts: number; sentAt: number }
const g = globalThis as unknown as { __otp?: Map<string, OtpEntry> };
const otps = (g.__otp ??= new Map());

export function issueOtp(phone: string) {
  const prev = otps.get(phone);
  if (prev && Date.now() - prev.sentAt < 30_000) throw new HttpError(429, 'Код уже отправлен. Повторно — через 30 секунд.');
  const code = String(crypto.randomInt(100000, 1000000));
  otps.set(phone, { code, exp: Date.now() + 5 * 60_000, attempts: 0, sentAt: Date.now() });
  console.log(`[otp] код для ${phone.slice(0, 4)}***${phone.slice(-2)}: ${code}`);
  return code;
}

export function checkOtp(phone: string, code: string) {
  const e = otps.get(phone);
  if (!e || e.exp < Date.now()) throw new HttpError(400, 'Код истёк. Запросите новый.');
  if (e.attempts >= 5) {
    otps.delete(phone);
    throw new HttpError(429, 'Слишком много попыток. Запросите новый код.');
  }
  e.attempts++;
  const ok = code.length === e.code.length && crypto.timingSafeEqual(Buffer.from(code), Buffer.from(e.code));
  if (!ok) throw new HttpError(400, 'Неверный код');
  otps.delete(phone);
}
