import { addWait, removeWait, waitlistOf } from '@/server/care';
import { handler, HttpError, intParam, query, readJson } from '@/server/http';
import { identity } from '@/server/patients';
import { requireSession } from '@/server/session';

/** Лист ожидания: пациент хочет попасть раньше — приложение сообщит, когда освободится время. */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  return waitlistOf(s.phone);
});

export const POST = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const b = await readJson<{ branch_id?: number; service_id?: number; service_name?: string; staff_id?: number; staff_name?: string; before_date?: string }>(req);
  if (!b.branch_id || !b.service_id || !b.staff_id || !b.before_date || !/^\d{4}-\d{2}-\d{2}$/.test(b.before_date)) {
    throw new HttpError(400, 'Не указаны услуга, врач или дата');
  }
  const { main } = await identity(s);
  const id = addWait({
    phone: s.phone, patient_id: main?.id ?? s.patientIds[0], branch_id: b.branch_id, service_id: b.service_id,
    service_name: String(b.service_name ?? '').slice(0, 200), staff_id: b.staff_id, staff_name: String(b.staff_name ?? '').slice(0, 200), before_date: b.before_date,
  });
  return { id };
});

export const DELETE = handler(async (req) => {
  const s = requireSession(req, 'patient');
  removeWait(s.phone, intParam(query(req).get('id'), 'id'));
  return { ok: true };
});
