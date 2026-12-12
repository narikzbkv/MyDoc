import { splitSlots } from '@/server/appointments';
import { handler, HttpError, intParam, query } from '@/server/http';
import { apiGet } from '@/server/mydoc';
import { requireSession } from '@/server/session';

interface Availability {
  date: string | null;
  master_id: number;
  min_duration: number | null;
  slots: { from: number; to: number; from_time: string; to_time: string }[];
  available_dates: string[];
}

export const GET = handler(async (req) => {
  requireSession(req, 'patient');
  const q = query(req);
  const branchId = intParam(q.get('branch_id'), 'branch_id');
  const serviceId = intParam(q.get('service_id'), 'service_id');
  const staffId = intParam(q.get('staff_id'), 'staff_id');
  const date = q.get('date') || undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Дата должна быть в формате YYYY-MM-DD');

  const r = await apiGet<Availability>(
    '/bookingavailability',
    { branch_id: branchId, service_ids: serviceId, staff_id: staffId, datetime: date },
    10_000,
  );
  if (!r.IsSuccess || !r.Data) throw new HttpError(409, r.Error || 'Не удалось получить свободное время');
  const d = r.Data;
  return {
    date: d.date,
    availableDates: d.available_dates ?? [],
    durationSec: d.min_duration ?? 0,
    times: splitSlots(d.slots ?? [], d.min_duration ?? 0),
  };
});
