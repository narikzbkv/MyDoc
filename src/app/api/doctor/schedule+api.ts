import { requireDoctorBranch } from '@/server/access';
import { dayStartTs, enrich, todayAlmaty, type JournalRow } from '@/server/appointments';
import { patientById } from '@/server/directory';
import { handler, HttpError, intParam, query } from '@/server/http';
import { getAllCursor, getList } from '@/server/mydoc';
import { requireSession } from '@/server/session';

/** Расписание врача на день в выбранной клинике. */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'doctor');
  const q = query(req);
  const branchId = intParam(q.get('branch_id'), 'branch_id');
  const date = q.get('date') || todayAlmaty();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Дата должна быть в формате YYYY-MM-DD');
  await requireDoctorBranch(s, branchId);

  const rows = await getAllCursor<JournalRow>('/journal', { master_id: s.doctorId!, branch_id: branchId, day: date }, 15_000);
  const names = new Map<number, string>();
  for (const pid of Array.from(new Set(rows.map((r) => r.patient_id)))) {
    const p = await patientById(pid);
    if (p) names.set(pid, p.fio);
  }
  const appointments = await enrich(rows, names);
  const work = await getList<{ time_from: number; time_to: number }>(
    '/worktime',
    { user_id: s.doctorId!, branch_id: branchId, day: dayStartTs(date) },
    60_000,
  );
  const active = appointments.filter((a) => !a.cancelled);
  return {
    date,
    appointments,
    summary: {
      total: active.length,
      cancelled: appointments.length - active.length,
      done: active.filter((a) => a.status === 2).length,
      minutes: active.reduce((m, a) => m + a.durationMin, 0),
    },
    workHours: work.map((w) => ({ from: w.time_from, to: w.time_to })),
  };
});
