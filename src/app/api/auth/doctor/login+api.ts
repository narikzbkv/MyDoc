import crypto from 'node:crypto';

import { publicUser } from '@/server/access';
import { checkOtp, doctorBranchIds, findDoctor, findPatients, guardAttempts, isManager, resetAttempts } from '@/server/auth';
import { config } from '@/server/config';
import { warmUp } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { issueToken, mergeSession, normalizePhone } from '@/server/session';

export const POST = handler(async (req) => {
  const body = await readJson<{ phone?: string; code?: string; password?: string }>(req);
  const phone = normalizePhone(body.phone ?? '');
  guardAttempts(`doctor:${phone}`);

  if (body.code) {
    checkOtp(phone, String(body.code).trim());
  } else if (body.password) {
    const expected = config.doctorLogins.get(phone) || config.doctorDemoPassword;
    if (!expected) {
      throw new HttpError(400, 'Для этого номера вход по паролю не настроен — войдите по коду из WhatsApp');
    }
    const a = Buffer.from(String(body.password));
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(400, 'Неверный номер или пароль');
  } else {
    throw new HttpError(400, 'Введите код или пароль');
  }

  const doctor = await findDoctor(phone);
  if (!doctor) throw new HttpError(404, 'Сотрудник с таким номером не найден в MyDoc');
  const branchIds = await doctorBranchIds(doctor.id);
  if (!branchIds.length) throw new HttpError(403, 'У сотрудника нет доступных клиник');
  resetAttempts(`doctor:${phone}`);

  const session = mergeSession(req, {
    phone,
    roles: ['doctor'],
    patientIds: [],
    doctorId: doctor.id,
    doctorName: doctor.fullname,
    manager: await isManager(doctor.id, doctor.fullname),
  });
  session.active = 'doctor';
  const patients = session.roles.includes('patient') ? [] : await findPatients(phone);
  warmUp();
  return {
    token: issueToken(session),
    user: publicUser(session),
    otherRoleAvailable: patients.length ? 'patient' : null,
  };
});
