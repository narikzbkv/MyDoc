import { config } from './config';
import { apiGet, getAllCursor, getAllPages, getList } from './mydoc';

/** Справочники MyDoc с кэшированием (данные меняются редко, а лимит API жёсткий). */

const MIN = 60_000;

export interface Branch { id: number; name: string; short_name: string; director: string; bin: string }
export interface User { id: number; fullname: string; username: string }
export interface Position { id: number; name: string; branch_id: number }
export interface UserPosition { id: number; user_id: number; pos_id: string; branch_id: number }
export interface Service {
  id: number; branch_id: number; cat_id: number; name: string; cost: string; duration: number;
  isonline: number; onlinename: string; status: number;
}
export interface Patient {
  id: number; branch_id: number; fio: string; dob: string; sex: number; phone: string; iin: string;
  resident: number; passport: string; address: string; flat_num: string; online_access: number; send_notice: number;
  description?: string;
}
export interface Cashbox { id: number; branch_id: number; name: string; cashtype: number }
export interface BookingStaff {
  id: number; fullname: string; position: string; photo: string | null; reviews_count: number;
  rating: number | null; duration: number | null; cost: number | null;
}

export const branches = () => getAllPages<Branch>('/branches', {}, 10 * MIN);
export const users = () => getAllPages<User>('/users', {}, 10 * MIN);
export const positions = () => getAllPages<Position>('/positions', {}, 30 * MIN);
export const userPositions = () => getAllPages<UserPosition>('/userpositions', {}, 10 * MIN);
export const cashboxes = () => getAllPages<Cashbox>('/cashboxes', {}, 30 * MIN);
export const servicesOf = (branchId: number) => getAllPages<Service>('/services', { branch_id: branchId }, 10 * MIN);
export const bookingStaff = (branchId: number, serviceIds?: string) =>
  getList<BookingStaff>('/bookingstaff', { branch_id: branchId, service_ids: serviceIds }, 2 * MIN);

export async function branchMap() {
  return new Map((await branches()).map((b) => [b.id, b]));
}
export async function userMap() {
  return new Map((await users()).map((u) => [u.id, u]));
}

export async function serviceMap(branchIds: number[]) {
  const map = new Map<number, Service>();
  for (const id of Array.from(new Set(branchIds))) for (const s of await servicesOf(id)) map.set(s.id, s);
  return map;
}

/** Должности сотрудника (по филиалам). */
export async function positionsOf(userId: number) {
  const [ups, pos] = await Promise.all([userPositions(), positions()]);
  const pmap = new Map(pos.map((p) => [String(p.id), p.name]));
  return ups.filter((u) => u.user_id === userId).map((u) => ({ branchId: u.branch_id, name: pmap.get(String(u.pos_id)) ?? '' }));
}

export async function positionNameMap() {
  const [ups, pos] = await Promise.all([userPositions(), positions()]);
  const pmap = new Map(pos.map((p) => [String(p.id), p.name]));
  const out = new Map<number, string>();
  for (const u of ups) if (!out.has(u.user_id)) out.set(u.user_id, pmap.get(String(u.pos_id)) ?? '');
  return out;
}

export async function patientsByPhone(phone: string): Promise<Patient[]> {
  const list = await getAllCursor<Patient>('/patients', { phone }, 2 * MIN, 2);
  return list.filter((p) => String(p.phone).replace(/\D/g, '') === phone);
}

export async function patientById(id: number): Promise<Patient | null> {
  const list = await getList<Patient>('/patients', { id }, 2 * MIN);
  return list.find((p) => p.id === id) ?? null;
}

export async function kzCountryId(): Promise<number> {
  const list = await getList<{ id: number }>('/countries', { code: 'KZ' }, 24 * 60 * MIN);
  return list[0]?.id ?? 1;
}

export async function patientSourceId(): Promise<number> {
  if (config.patientSourceId) return config.patientSourceId;
  const list = await getAllPages<{ id: number; name: string }>('/patientsources', {}, 60 * MIN);
  const preferred = list.find((s) => /интернет|онлайн|приложен/i.test(s.name));
  return (preferred ?? list[0])?.id ?? 0;
}

/** Прогрев кэша справочников, чтобы первый вход не упирался в лимит API. */
export function warmUp() {
  const g = globalThis as unknown as { __mydocWarm?: number };
  if (g.__mydocWarm && Date.now() - g.__mydocWarm < 5 * MIN) return;
  g.__mydocWarm = Date.now();
  (async () => {
    try {
      const bs = await branches();
      await users();
      await userPositions();
      await positions();
      for (const b of bs) await servicesOf(b.id);
    } catch (e) {
      console.warn('[warmup]', (e as Error).message);
    }
  })();
}

export { apiGet, getList };
