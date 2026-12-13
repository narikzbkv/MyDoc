import { journalOfPatients } from '@/server/appointments';
import { updateVisit, visitState, type Questionnaire } from '@/server/care';
import { handler, HttpError, intParam, query, readJson } from '@/server/http';
import { doctorOwner, notify } from '@/server/notify';
import { requireSession, type Session } from '@/server/session';

async function ownRecord(s: Session, recordId: number) {
  const row = (await journalOfPatients(s.patientIds)).find((r) => r.id === recordId);
  if (!row) throw new HttpError(404, 'Запись не найдена');
  return row;
}

/** Состояние визита: подтверждение, приход, анкета, отзыв. */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const id = intParam(query(req).get('record_id'), 'record_id');
  await ownRecord(s, id);
  return visitState(id);
});

const clip = (v: unknown, n = 1000) => String(v ?? '').trim().slice(0, n);

export const POST = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const b = await readJson<{ record_id?: number; action?: string; stars?: number; review?: string; questionnaire?: Partial<Questionnaire> }>(req);
  const row = await ownRecord(s, intParam(String(b.record_id ?? ''), 'record_id'));
  const rec = { recordId: row.id, patientId: row.patient_id, branchId: row.branch_id, doctorId: row.master_id };
  const doctor = doctorOwner(row.master_id);

  switch (b.action) {
    case 'confirm':
    case 'decline':
      if (row.rec_status === 0) throw new HttpError(409, 'Запись уже отменена');
      return updateVisit(rec, { confirm: b.action === 'confirm' ? 'yes' : 'no' });
    case 'arrived': {
      const st = updateVisit(rec, { arrived: true });
      notify(doctor, { kind: 'arrived', title: 'Пациент в клинике', body: `${s.patientName ?? 'Пациент'} отметил(а) приход`, link: `/doctor-patient/${row.patient_id}`, branchId: row.branch_id, dedupe: `arr:${row.id}` });
      return st;
    }
    case 'questionnaire': {
      const q = b.questionnaire ?? {};
      const data: Questionnaire = {
        complaints: clip(q.complaints), since: clip(q.since, 200), meds: clip(q.meds, 500), allergies: clip(q.allergies, 500),
        chronic: clip(q.chronic, 500), notes: clip(q.notes),
      };
      if (!Object.values(data).some(Boolean)) throw new HttpError(400, 'Заполните хотя бы одно поле анкеты');
      const st = updateVisit(rec, { questionnaire: data });
      notify(doctor, { kind: 'questionnaire', title: 'Пациент заполнил анкету перед приёмом', body: data.complaints.slice(0, 120), link: `/doctor-patient/${row.patient_id}`, branchId: row.branch_id, dedupe: `q:${row.id}` });
      return st;
    }
    case 'review': {
      const stars = Math.round(Number(b.stars));
      if (!(stars >= 1 && stars <= 5)) throw new HttpError(400, 'Поставьте оценку от 1 до 5');
      return updateVisit(rec, { stars, review: clip(b.review, 1000) });
    }
    default:
      throw new HttpError(400, 'Неизвестное действие');
  }
});
