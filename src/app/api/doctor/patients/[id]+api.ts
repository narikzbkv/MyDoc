import { doctorAccess } from '@/server/access';
import { enrich } from '@/server/appointments';
import { followupsOfDoctor, visitStates } from '@/server/care';
import { patientById } from '@/server/directory';
import { handler, HttpError, intParam } from '@/server/http';
import { fetchSeeing, localProtocols, rowsToProtocols } from '@/server/protocols';
import { requireSession } from '@/server/session';

function age(dob: string) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dob || '');
  if (!m) return null;
  const birth = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const now = new Date();
  let a = now.getFullYear() - birth.getFullYear();
  if (now < new Date(now.getFullYear(), birth.getMonth(), birth.getDate())) a--;
  return a;
}

/** Карточка пациента для врача: данные, история обращений и протоколы — только в клиниках врача. */
export const GET = handler(async (req, params) => {
  const s = requireSession(req, 'doctor');
  const id = intParam(params.id, 'id');
  const { branchIds, rows } = await doctorAccess(s, id);
  const p = await patientById(id);
  if (!p) throw new HttpError(404, 'Пациент не найден');

  const history = (await enrich(rows, new Map([[p.id, p.fio]]))).reverse();
  const seeing = (await fetchSeeing({ patient_id: id })).filter((r) => branchIds.includes(r.branch_id));
  const protocols = [...(await rowsToProtocols(seeing)), ...(await localProtocols({ patientIds: [id], branchIds }))]
    .sort((a, b) => b.createdAt - a.createdAt);

  // Анкеты пациента перед приёмами (только по записям в клиниках врача).
  const states = visitStates(history.map((a) => a.id));
  const questionnaires = history
    .map((a) => ({ recordId: a.id, date: a.date, time: a.timeFrom, doctorName: a.doctorName, q: states.get(a.id)?.questionnaire, at: states.get(a.id)?.questionnaireAt }))
    .filter((x) => x.q);

  return {
    questionnaires,
    followups: followupsOfDoctor(s.doctorId!, id),
    patient: {
      id: p.id,
      fio: p.fio,
      dob: p.dob,
      age: age(p.dob),
      sex: p.sex === 1 ? 'Мужской' : 'Женский',
      phone: p.phone,
      iin: p.iin,
      address: [p.address, p.flat_num && `кв. ${p.flat_num}`].filter(Boolean).join(', '),
      note: p.description || '',
    },
    history,
    protocols,
  };
});
