import { requireDoctorBranch } from '@/server/access';
import { almaty, dayStartTs, enrich, todayAlmaty, type JournalRow } from '@/server/appointments';
import { visitStates } from '@/server/care';
import { all } from '@/server/db';
import { fetchSeeing } from '@/server/protocols';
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

  // Отметки пациента (подтвердил / в клинике / анкета) и заполнен ли протокол по приёму.
  const states = visitStates(appointments.map((a) => a.id));
  const localRecs = new Set(
    all<{ record_id: number }>('SELECT record_id FROM protocols WHERE doctor_id = ? AND record_id IS NOT NULL', s.doctorId!).map((r) => r.record_id),
  );
  const seeing = await fetchSeeing({ user_id: s.doctorId!, branch_id: branchId, status: 1 }, 60_000);
  const seenKey = new Set(seeing.map((r) => `${r.patient_id}:${almaty(r.create_date).date}`));
  const extra = Object.fromEntries(
    appointments.map((a) => {
      const st = states.get(a.id)!;
      return [a.id, {
        confirm: st.confirm,
        arrived: Boolean(st.arrivedAt),
        questionnaire: Boolean(st.questionnaire),
        protocolDone: localRecs.has(a.id) || seenKey.has(`${a.patientId}:${a.date}`),
      }];
    }),
  );
  const nowTs = Date.now() / 1000;
  const unfilled = active.filter((a) => a.end < nowTs && a.status !== 3 && !extra[a.id].protocolDone).length;

  return {
    date,
    appointments,
    extra,
    unfilled,
    summary: {
      total: active.length,
      cancelled: appointments.length - active.length,
      done: active.filter((a) => a.status === 2).length,
      minutes: active.reduce((m, a) => m + a.durationMin, 0),
    },
    workHours: work.map((w) => ({ from: w.time_from, to: w.time_to })),
  };
});
