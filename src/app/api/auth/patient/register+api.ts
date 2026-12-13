import { publicUser } from '@/server/access';
import { guardAttempts } from '@/server/auth';
import { config } from '@/server/config';
import { branches, getList, kzCountryId, patientsByPhone, patientSourceId, type Patient } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { apiSend, invalidate } from '@/server/mydoc';
import { issueToken, mergeSession, normalizePhone } from '@/server/session';

/**
 * Регистрация нового пациента: создаёт карточку в MyDoc (POST /patients), чтобы записаться впервые.
 * Защита: если номер или ИИН уже есть в MyDoc — регистрация запрещена, нужен вход по паролю
 * (иначе по чужому ИИН можно было бы получить доступ к чужой карточке).
 * Пароль для следующих входов MyDoc присылает в WhatsApp после первой записи.
 */
export const POST = handler(async (req) => {
  if (!config.allowRegistration) throw new HttpError(403, 'Регистрация в приложении отключена клиникой');
  const b = await readJson<{
    phone?: string; fio?: string; dob?: string; sex?: string | number; iin?: string; resident?: boolean; passport?: string; branch_id?: number; address?: string;
  }>(req);
  const phone = normalizePhone(b.phone ?? '');
  guardAttempts(`register:${phone}`);
  const fio = String(b.fio ?? '').trim().replace(/\s+/g, ' ');
  const dob = String(b.dob ?? '').trim();
  const resident = b.resident !== false;
  const iin = String(b.iin ?? '').replace(/\D/g, '');
  const passport = String(b.passport ?? '').trim();
  const sex = String(b.sex) === '1' ? '1' : '0';

  if (phone.length !== 11) throw new HttpError(400, 'Проверьте номер телефона');
  if (fio.split(' ').length < 2 || fio.length > 200) throw new HttpError(400, 'Укажите фамилию и имя полностью');
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dob);
  if (!m || Number(m[3]) < 1900 || new Date(`${m[3]}-${m[2]}-${m[1]}`) > new Date()) throw new HttpError(400, 'Дата рождения в формате ДД.ММ.ГГГГ');
  if (resident && !/^\d{12}$/.test(iin)) throw new HttpError(400, 'ИИН должен содержать 12 цифр');
  if (!resident && passport.length < 5) throw new HttpError(400, 'Укажите номер паспорта');
  const branchId = Number(b.branch_id);
  if (!(await branches()).some((x) => x.id === branchId)) throw new HttpError(400, 'Выберите клинику');

  if ((await patientsByPhone(phone)).length) {
    throw new HttpError(409, 'Этот номер уже зарегистрирован в MyDoc. Войдите по паролю из WhatsApp.');
  }
  if (resident && (await getList<Patient>('/patients', { iin }, 0)).length) {
    throw new HttpError(409, 'Пациент с этим ИИН уже есть в MyDoc. Войдите по номеру, указанному в клинике, или обратитесь в регистратуру.');
  }

  const r = await apiSend<Patient & { id: number }>('POST', '/patients', {
    branch_id: branchId,
    source: await patientSourceId(),
    country_id: await kzCountryId(),
    cl_name: fio,
    cl_dob: dob,
    cl_sex: sex,
    cl_phone: phone,
    cl_resident: resident ? 1 : 0,
    ...(resident ? { cl_iin: iin } : { cl_passport: passport }),
    ...(b.address ? { rec_address: String(b.address).slice(0, 200) } : {}),
  });
  if (!r.IsSuccess || !r.Data?.id) throw new HttpError(409, r.Error || 'Не удалось создать карточку пациента');
  if (normalizePhone(String(r.Data.phone ?? phone)) !== phone) throw new HttpError(409, 'Карточка с такими данными уже существует. Обратитесь в регистратуру.');
  invalidate('/patients');

  const session = mergeSession(req, { phone, roles: ['patient'], patientIds: [r.Data.id], patientName: r.Data.fio || fio });
  session.active = 'patient';
  return { token: issueToken(session), user: publicUser(session), otherRoleAvailable: null, created: true };
});
