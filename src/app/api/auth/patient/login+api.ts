import { publicUser } from '@/server/access';
import { findDoctor, findPatients, guardAttempts, resetAttempts, verifyPatientPassword } from '@/server/auth';
import { warmUp } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { issueToken, mergeSession, normalizePhone } from '@/server/session';

export const POST = handler(async (req) => {
  const body = await readJson<{ phone?: string; password?: string }>(req);
  const phone = normalizePhone(body.phone ?? '');
  const password = String(body.password ?? '');
  if (!password) throw new HttpError(400, 'Введите пароль');
  guardAttempts(`patient:${phone}`);

  const patients = await findPatients(phone);
  if (!patients.length) {
    throw new HttpError(404, 'Номер не найден в MyDoc. Пароль выдаётся при первой записи в клинику.');
  }
  if (!(await verifyPatientPassword(phone, password))) throw new HttpError(400, 'Неверный номер телефона или пароль');
  resetAttempts(`patient:${phone}`);

  const session = mergeSession(req, {
    phone,
    roles: ['patient'],
    patientIds: patients.map((p) => p.id),
    patientName: patients[0].fio,
  });
  const doctor = await findDoctor(phone);
  warmUp();
  return {
    token: issueToken(session),
    user: publicUser(session),
    otherRoleAvailable: doctor && !session.roles.includes('doctor') ? 'doctor' : null,
  };
});
