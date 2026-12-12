import { config } from './config';
import { branchMap, positionNameMap, serviceMap, userMap } from './directory';
import { getAllCursor } from './mydoc';

export interface JournalRow {
  id: number; patient_id: number; dateadd: number; day: number; timefrom: number; timeto: number;
  comment: string | null; master_id: number; status: number; rec_status: number; branch_id: number;
  last_update_time: string;
  details: { detail_id: number; service_id: number; cost: number; qty?: number; duration: number; detail_status: number }[];
}

export interface Appointment {
  id: number;
  branchId: number;
  branchName: string;
  patientId: number;
  patientName?: string;
  doctorId: number;
  doctorName: string;
  doctorPosition: string;
  services: { id: number; name: string; cost: number; duration: number; categoryId?: number }[];
  start: number;
  end: number;
  date: string;
  timeFrom: string;
  timeTo: string;
  status: number;
  statusLabel: string;
  cancelled: boolean;
  upcoming: boolean;
  totalCost: number;
  durationMin: number;
}

export const STATUS_LABELS: Record<number, string> = {
  1: 'Ожидание',
  2: 'Пришёл',
  3: 'Не пришёл',
  4: 'Подтверждена',
  5: 'Есть предоплата',
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Дата/время в Asia/Almaty из unix-секунд. */
export function almaty(ts: number) {
  const d = new Date((ts + config.tzOffsetSec) * 1000);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

export const secToHHMM = (s: number) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}`;

export function todayAlmaty() {
  return almaty(Math.floor(Date.now() / 1000)).date;
}

/** День YYYY-MM-DD → unix начала суток по Алматы. */
export function dayStartTs(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 1000 - config.tzOffsetSec;
}

export async function enrich(rows: JournalRow[], patientNames?: Map<number, string>): Promise<Appointment[]> {
  const [bmap, umap, posMap, smap] = await Promise.all([
    branchMap(),
    userMap(),
    positionNameMap(),
    serviceMap(rows.map((r) => r.branch_id)),
  ]);
  const now = Date.now() / 1000;
  return rows
    .map((r) => {
      // В реальных ответах timefrom/timeto — секунды от начала суток.
      const tf = r.timefrom > 86400 ? r.timefrom - r.day : r.timefrom;
      const tt = r.timeto > 86400 ? r.timeto - r.day : r.timeto;
      const start = r.day + tf;
      const end = r.day + tt;
      const details = (r.details || []).filter((d) => d.detail_status !== 0);
      const services = details.map((d) => {
        const s = smap.get(d.service_id);
        return {
          id: d.service_id,
          name: s?.onlinename || s?.name || `Услуга #${d.service_id}`,
          cost: Number(d.cost) || 0,
          duration: d.duration,
          categoryId: s?.cat_id,
        };
      });
      const cancelled = r.rec_status === 0;
      return {
        id: r.id,
        branchId: r.branch_id,
        branchName: bmap.get(r.branch_id)?.short_name || bmap.get(r.branch_id)?.name || `Филиал ${r.branch_id}`,
        patientId: r.patient_id,
        patientName: patientNames?.get(r.patient_id),
        doctorId: r.master_id,
        doctorName: umap.get(r.master_id)?.fullname ?? `Врач #${r.master_id}`,
        doctorPosition: posMap.get(r.master_id) ?? '',
        services,
        start,
        end,
        date: almaty(r.day).date,
        timeFrom: secToHHMM(tf),
        timeTo: secToHHMM(tt),
        status: r.status,
        statusLabel: cancelled ? 'Отменена' : (STATUS_LABELS[r.status] ?? `Статус ${r.status}`),
        cancelled,
        upcoming: !cancelled && end > now,
        totalCost: services.reduce((a, s) => a + s.cost, 0),
        durationMin: Math.round((tt - tf) / 60),
      } satisfies Appointment;
    })
    .sort((a, b) => a.start - b.start);
}

export async function journalOfPatients(patientIds: number[], ttlMs = 15_000) {
  const rows: JournalRow[] = [];
  for (const id of patientIds) rows.push(...(await getAllCursor<JournalRow>('/journal', { patient_id: id }, ttlMs)));
  return rows;
}

/** Нарезка свободных окон на конкретные времена начала. */
export function splitSlots(slots: { from: number; to: number }[], durationSec: number, stepSec = 900) {
  const step = stepSec;
  const out: string[] = [];
  for (const w of slots) {
    for (let t = w.from; t + Math.max(durationSec, 60) <= w.to; t += step) out.push(secToHHMM(t));
  }
  return Array.from(new Set(out));
}
