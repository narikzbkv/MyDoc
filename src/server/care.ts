import { almaty, secToHHMM, todayAlmaty } from './appointments';
import { all, now, one, run } from './db';
import { userMap } from './directory';
import { apiGet, getAllCursor } from './mydoc';
import { notify, patientOwner } from './notify';

/**
 * «Забота о пациенте»: подтверждение визита, отметка прихода, анкета, отзыв, лист ожидания,
 * контрольный визит и отслеживание изменений записей в MyDoc (/journaldatalog).
 * В API MyDoc нет методов для этих сценариев — состояние хранится в БД приложения.
 */

export interface VisitState {
  recordId: number;
  confirm: 'yes' | 'no' | null;
  confirmAt: number | null;
  arrivedAt: number | null;
  questionnaire: Questionnaire | null;
  questionnaireAt: number | null;
  stars: number | null;
  review: string | null;
}
export interface Questionnaire { complaints: string; since: string; meds: string; allergies: string; chronic: string; notes: string }

interface VisitRow {
  record_id: number; patient_id: number; branch_id: number; doctor_id: number; confirm: string | null; confirm_at: number | null;
  arrived_at: number | null; questionnaire: string | null; questionnaire_at: number | null; stars: number | null; review: string | null;
}

const toState = (r: VisitRow | undefined, recordId: number): VisitState => ({
  recordId,
  confirm: (r?.confirm as 'yes' | 'no' | null) ?? null,
  confirmAt: r?.confirm_at ?? null,
  arrivedAt: r?.arrived_at ?? null,
  questionnaire: r?.questionnaire ? (JSON.parse(r.questionnaire) as Questionnaire) : null,
  questionnaireAt: r?.questionnaire_at ?? null,
  stars: r?.stars ?? null,
  review: r?.review ?? null,
});

export function visitState(recordId: number): VisitState {
  return toState(one<VisitRow>('SELECT * FROM visits WHERE record_id = ?', recordId), recordId);
}

export function visitStates(recordIds: number[]): Map<number, VisitState> {
  const out = new Map<number, VisitState>();
  if (!recordIds.length) return out;
  const rows = all<VisitRow>(`SELECT * FROM visits WHERE record_id IN (${recordIds.map(() => '?').join(',')})`, ...recordIds);
  for (const id of recordIds) out.set(id, toState(rows.find((r) => r.record_id === id), id));
  return out;
}

export function updateVisit(
  rec: { recordId: number; patientId: number; branchId: number; doctorId: number },
  patch: Partial<{ confirm: 'yes' | 'no'; arrived: boolean; questionnaire: Questionnaire; stars: number; review: string }>,
) {
  run(
    'INSERT OR IGNORE INTO visits (record_id, patient_id, branch_id, doctor_id) VALUES (?, ?, ?, ?)',
    rec.recordId, rec.patientId, rec.branchId, rec.doctorId,
  );
  const t = now();
  if (patch.confirm) run('UPDATE visits SET confirm = ?, confirm_at = ? WHERE record_id = ?', patch.confirm, t, rec.recordId);
  if (patch.arrived) run('UPDATE visits SET arrived_at = ? WHERE record_id = ?', t, rec.recordId);
  if (patch.questionnaire) run('UPDATE visits SET questionnaire = ?, questionnaire_at = ? WHERE record_id = ?', JSON.stringify(patch.questionnaire), t, rec.recordId);
  if (patch.stars) run('UPDATE visits SET stars = ?, review = ?, review_at = ? WHERE record_id = ?', patch.stars, patch.review ?? '', t, rec.recordId);
  return visitState(rec.recordId);
}

/** Отзывы пациентов о враче, оставленные в приложении (в API MyDoc отзывы только читаются). */
export function appReviews(doctorId: number) {
  return all<{ stars: number; review: string; review_at: number }>(
    'SELECT stars, review, review_at FROM visits WHERE doctor_id = ? AND stars IS NOT NULL ORDER BY review_at DESC LIMIT 50',
    doctorId,
  );
}

/* ---------- Лист ожидания ---------- */

export interface WaitEntry {
  id: number; branchId: number; serviceId: number; serviceName: string; staffId: number; staffName: string; beforeDate: string;
  createdAt: number; foundDate: string | null; active: boolean;
}
interface WaitRow {
  id: number; phone: string; patient_id: number; branch_id: number; service_id: number; service_name: string; staff_id: number; staff_name: string;
  before_date: string; created_at: number; checked_at: number; found_date: string | null; active: number;
}
const toWait = (r: WaitRow): WaitEntry => ({
  id: r.id, branchId: r.branch_id, serviceId: r.service_id, serviceName: r.service_name, staffId: r.staff_id, staffName: r.staff_name,
  beforeDate: r.before_date, createdAt: r.created_at, foundDate: r.found_date, active: r.active === 1,
});

export function waitlistOf(phone: string): WaitEntry[] {
  return all<WaitRow>('SELECT * FROM waitlist WHERE phone = ? AND active = 1 ORDER BY id DESC', phone).map(toWait);
}

export function addWait(e: Omit<WaitRow, 'id' | 'created_at' | 'checked_at' | 'found_date' | 'active'>) {
  const dup = one<{ id: number }>(
    'SELECT id FROM waitlist WHERE phone = ? AND service_id = ? AND staff_id = ? AND active = 1',
    e.phone, e.service_id, e.staff_id,
  );
  if (dup) {
    run('UPDATE waitlist SET before_date = ?, found_date = NULL, checked_at = 0 WHERE id = ?', e.before_date, dup.id);
    return dup.id;
  }
  const r = run(
    `INSERT INTO waitlist (phone, patient_id, branch_id, service_id, service_name, staff_id, staff_name, before_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    e.phone, e.patient_id, e.branch_id, e.service_id, e.service_name, e.staff_id, e.staff_name, e.before_date, now(),
  );
  return Number(r.lastInsertRowid);
}

export function removeWait(phone: string, id: number) {
  run('UPDATE waitlist SET active = 0 WHERE id = ? AND phone = ?', id, phone);
}

interface Availability { date: string | null; available_dates: string[]; slots: { from: number }[] }

/** Проверка листа ожидания: освободилось ли время раньше желаемой даты (не чаще раза в 10 минут на запись). */
export async function checkWaitlist(phone: string) {
  const rows = all<WaitRow>('SELECT * FROM waitlist WHERE phone = ? AND active = 1 AND checked_at < ?', phone, now() - 600);
  const today = todayAlmaty();
  for (const w of rows.slice(0, 3)) {
    run('UPDATE waitlist SET checked_at = ? WHERE id = ?', now(), w.id);
    if (w.before_date < today) {
      run('UPDATE waitlist SET active = 0 WHERE id = ?', w.id);
      continue;
    }
    const r = await apiGet<Availability>('/bookingavailability', { branch_id: w.branch_id, service_ids: w.service_id, staff_id: w.staff_id }, 60_000);
    const first = r.IsSuccess ? (r.Data?.available_dates ?? []).find((d) => d >= today && d < w.before_date) : undefined;
    if (first && first !== w.found_date) {
      run('UPDATE waitlist SET found_date = ? WHERE id = ?', first, w.id);
      notify(patientOwner(phone), {
        kind: 'waitlist',
        title: 'Освободилось время раньше',
        body: `${w.service_name} · ${w.staff_name}: свободно ${first.split('-').reverse().join('.')}. Успейте записаться.`,
        link: `/book?branchId=${w.branch_id}&serviceId=${w.service_id}&serviceName=${encodeURIComponent(w.service_name)}&staffId=${w.staff_id}&staffName=${encodeURIComponent(w.staff_name)}`,
        branchId: w.branch_id,
        dedupe: `wait:${w.id}:${first}`,
      });
    }
  }
}

/* ---------- Контрольный визит ---------- */

export interface Followup {
  id: number; patientId: number; branchId: number; doctorId: number; doctorName: string; serviceId: number | null; serviceName: string | null;
  dueDate: string; note: string; createdAt: number; done: boolean;
}
interface FollowRow {
  id: number; patient_id: number; phone: string; branch_id: number; doctor_id: number; doctor_name: string; service_id: number | null;
  service_name: string | null; due_date: string; note: string; protocol_id: string | null; created_at: number; notified: number; done: number;
}
const toFollow = (r: FollowRow): Followup => ({
  id: r.id, patientId: r.patient_id, branchId: r.branch_id, doctorId: r.doctor_id, doctorName: r.doctor_name, serviceId: r.service_id,
  serviceName: r.service_name, dueDate: r.due_date, note: r.note, createdAt: r.created_at, done: r.done === 1,
});

export function addFollowup(f: Omit<FollowRow, 'id' | 'created_at' | 'notified' | 'done'>) {
  run(
    `INSERT INTO followups (patient_id, phone, branch_id, doctor_id, doctor_name, service_id, service_name, due_date, note, protocol_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    f.patient_id, f.phone, f.branch_id, f.doctor_id, f.doctor_name, f.service_id, f.service_name, f.due_date, f.note, f.protocol_id, now(),
  );
  notify(patientOwner(f.phone), {
    kind: 'followup',
    title: 'Врач назначил контрольный визит',
    body: `${f.doctor_name}: явиться до ${f.due_date.split('-').reverse().join('.')}. ${f.note}`.trim(),
    link: '/patient',
    branchId: f.branch_id,
  });
}

export function followupsOfPatient(phone: string): Followup[] {
  return all<FollowRow>('SELECT * FROM followups WHERE phone = ? AND done = 0 ORDER BY due_date', phone).map(toFollow);
}
export function followupsOfDoctor(doctorId: number, patientId?: number): Followup[] {
  return all<FollowRow>(
    `SELECT * FROM followups WHERE doctor_id = ? ${patientId ? 'AND patient_id = ?' : ''} ORDER BY due_date`,
    ...(patientId ? [doctorId, patientId] : [doctorId]),
  ).map(toFollow);
}
export function closeFollowup(phone: string, id: number) {
  run('UPDATE followups SET done = 1 WHERE id = ? AND phone = ?', id, phone);
}

/** Напоминание о контрольном визите за 3 дня до срока. */
export function remindFollowups(phone: string) {
  const soon = almaty(now() + 3 * 86400).date;
  for (const f of all<FollowRow>('SELECT * FROM followups WHERE phone = ? AND done = 0 AND notified = 0 AND due_date <= ?', phone, soon)) {
    run('UPDATE followups SET notified = 1 WHERE id = ?', f.id);
    notify(patientOwner(phone), {
      kind: 'followup',
      title: 'Пора на контрольный приём',
      body: `${f.doctor_name} рекомендовал(а) визит до ${f.due_date.split('-').reverse().join('.')}.`,
      link: '/patient',
      branchId: f.branch_id,
      dedupe: `follow:${f.id}`,
    });
  }
}

/* ---------- Изменения записей в МИС (/journaldatalog) ---------- */

export function markAppAction(recordId: number) {
  run('INSERT INTO app_actions (record_id, at) VALUES (?, ?)', recordId, now());
}

interface LogRow { id: number; jr_id: number; author_id: number; operation_type: number; operation_date: number; data: string | Record<string, unknown>; branch_id: number }

/**
 * Пациент узнаёт об изменениях, сделанных клиникой (перенос, отмена, новая запись регистратурой),
 * без вебхуков: сравниваем журнал изменений MyDoc с моментом последней проверки.
 */
export async function watchJournal(phone: string, patientIds: number[], branchIds: number[]) {
  const t = now();
  const prev = one<{ last_ts: number }>('SELECT last_ts FROM journal_watch WHERE phone = ?', phone);
  run('INSERT INTO journal_watch (phone, last_ts) VALUES (?, ?) ON CONFLICT(phone) DO UPDATE SET last_ts = excluded.last_ts', phone, t);
  if (!prev || t - prev.last_ts < 60) return; // первая проверка — точка отсчёта
  const mine = new Set(all<{ record_id: number }>('SELECT record_id FROM app_actions WHERE at > ?', t - 3600).map((r) => r.record_id));
  const umap = await userMap();
  for (const branchId of branchIds) {
    const rows = await getAllCursor<LogRow>('/journaldatalog', { branch_id: branchId, operation_date_from: prev.last_ts - 5 }, 30_000, 2);
    for (const r of rows) {
      const d = (typeof r.data === 'string' ? JSON.parse(r.data || '{}') : r.data) as Record<string, string | number>;
      if (!patientIds.includes(Number(d.v1)) || mine.has(r.jr_id)) continue;
      const when = d.v2 ? `${almaty(Number(d.v2)).date.split('-').reverse().join('.')} ${secToHHMM(Number(d.v3) || 0)}` : '';
      const doctor = umap.get(Number(d.v8))?.fullname ?? '';
      const title = r.operation_type === 16 ? 'Клиника отменила запись' : r.operation_type === 14 ? 'Клиника записала вас на приём' : 'Клиника изменила запись';
      notify(patientOwner(phone), {
        kind: r.operation_type === 16 ? 'cancel' : 'booking',
        title,
        body: [when, doctor].filter(Boolean).join(' · '),
        link: r.operation_type === 16 ? undefined : `/appointment/${r.jr_id}`,
        branchId,
        dedupe: `log:${r.id}`,
      });
    }
  }
}
