import { journalOfPatients } from '@/server/appointments';
import { handler, HttpError, intParam, readJson } from '@/server/http';
import { apiSend, invalidate } from '@/server/mydoc';
import { markAppAction } from '@/server/care';
import { notify, patientOwner } from '@/server/notify';
import { requireSession, type Session } from '@/server/session';

async function ownRow(s: Session, id: number) {
  const row = (await journalOfPatients(s.patientIds, 0)).find((r) => r.id === id);
  if (!row) throw new HttpError(404, 'Запись не найдена');
  if (row.rec_status === 0) throw new HttpError(409, 'Запись уже отменена');
  return row;
}

/** Отмена записи (soft delete в MyDoc, слот освобождается). */
export const DELETE = handler(async (req, params) => {
  const s = requireSession(req, 'patient');
  const id = intParam(params.id, 'id');
  const row = await ownRow(s, id);
  const r = await apiSend<{ id: number; status: number }>('DELETE', `/appointments/${id}`, undefined, {
    branch_id: row.branch_id,
    comment: 'Отменено пациентом в мобильном приложении',
  });
  if (!r.IsSuccess) throw new HttpError(409, r.Error || 'Не удалось отменить запись');
  markAppAction(id);
  invalidate('/journal');
  invalidate('/bookingavailability');
  notify(patientOwner(s.phone), { kind: 'cancel', title: 'Запись отменена', body: `Запись №${id} отменена. Слот освобождён.`, branchId: row.branch_id });
  return r.Data;
});

/** Перенос записи на другую дату/время (тот же филиал и услуги). */
export const PATCH = handler(async (req, params) => {
  const s = requireSession(req, 'patient');
  const id = intParam(params.id, 'id');
  const b = await readJson<{ day?: string; time_from?: string; master_id?: number }>(req);
  if (!b.day || !b.time_from) throw new HttpError(400, 'Выберите новую дату и время');
  const row = await ownRow(s, id);
  const serviceIds = row.details.filter((d) => d.detail_status !== 0).map((d) => d.service_id);
  const r = await apiSend<{ id: number; day: string; time_from: string }>('PATCH', `/appointments/${id}`, {
    day: b.day,
    time_from: b.time_from,
    master_id: b.master_id || row.master_id,
    service_ids: serviceIds.join(','),
  });
  if (!r.IsSuccess) throw new HttpError(409, r.Error || 'Не удалось перенести запись');
  markAppAction(id);
  invalidate('/journal');
  invalidate('/bookingavailability');
  notify(patientOwner(s.phone), {
    kind: 'booking', title: 'Запись перенесена', body: `Новое время: ${b.day.split('-').reverse().join('.')} в ${b.time_from}`, link: `/appointment/${id}`, branchId: row.branch_id,
  });
  return r.Data;
});
