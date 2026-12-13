import { handler, HttpError, readJson } from '@/server/http';
import { issueToken, readSession, type Role } from '@/server/session';

/** Переключение кабинета для пользователя с двумя ролями: новая сессия с активной ролью. */
export const POST = handler(async (req) => {
  const s = readSession(req);
  if (!s) throw new HttpError(401, 'Сессия истекла. Войдите снова.');
  const { role } = await readJson<{ role?: Role }>(req);
  if (role !== 'patient' && role !== 'doctor') throw new HttpError(400, 'Неизвестная роль');
  if (!s.roles.includes(role)) throw new HttpError(403, 'Нет прав для этой роли');
  if (role === 'doctor' && !s.doctorId) throw new HttpError(403, 'Нет прав врача');
  const { exp: _exp, ...rest } = s;
  void _exp;
  return { token: issueToken({ ...rest, active: role }) };
});
