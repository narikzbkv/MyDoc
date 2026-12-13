import { doctorAccess } from '@/server/access';
import { ensureDoctorChat } from '@/server/chats';
import { patientById } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { normalizePhone, requireSession } from '@/server/session';

/** Врач открывает чат с пациентом из карточки (только пациент его клиники). */
export const POST = handler(async (req) => {
  const s = requireSession(req, 'doctor');
  const b = await readJson<{ patient_id?: number; branch_id?: number }>(req);
  if (!b.patient_id || !b.branch_id) throw new HttpError(400, 'Не указан пациент или клиника');
  const { branchIds } = await doctorAccess(s, b.patient_id);
  if (!branchIds.includes(b.branch_id)) throw new HttpError(403, 'Нет доступа к этой клинике');
  const p = await patientById(b.patient_id);
  if (!p) throw new HttpError(404, 'Пациент не найден');
  const chat = ensureDoctorChat({
    branchId: b.branch_id,
    patientPhone: normalizePhone(p.phone),
    patientId: p.id,
    patientName: p.fio,
    doctorId: s.doctorId!,
    doctorName: s.doctorName ?? '',
  });
  return { id: chat.id };
});
