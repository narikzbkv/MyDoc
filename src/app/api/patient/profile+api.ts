import { branchMap } from '@/server/directory';
import { now, one, run } from '@/server/db';
import { handler, HttpError, readJson } from '@/server/http';
import { ageOf, identity } from '@/server/patients';
import { requireSession } from '@/server/session';

const mask = (v: string) => (v && v.length > 4 ? `${'•'.repeat(v.length - 4)}${v.slice(-4)}` : v);

/** Поля, которые пациент может менять сам. ФИО, ИИН, дата рождения и телефон — идентификаторы МИС, меняются в регистратуре. */
export interface ProfileSettings {
  email: string;
  address: string;
  emergencyName: string;
  emergencyPhone: string;
  allergies: string;
  notifyApp: boolean;
  remindHours: number;
}
const DEFAULTS: ProfileSettings = { email: '', address: '', emergencyName: '', emergencyPhone: '', allergies: '', notifyApp: true, remindHours: 24 };

function readSettings(phone: string): ProfileSettings | null {
  const row = one<{ data: string }>('SELECT data FROM profiles WHERE phone = ?', phone);
  return row ? { ...DEFAULTS, ...(JSON.parse(row.data) as Partial<ProfileSettings>) } : null;
}

export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const { main, family } = await identity(s);
  if (!main) throw new HttpError(404, 'Карточка пациента не найдена');
  const bmap = await branchMap();
  const saved = readSettings(s.phone);
  const mydocAddress = [main.address, main.flat_num && `кв. ${main.flat_num}`].filter(Boolean).join(', ');
  return {
    main: {
      id: main.id,
      fio: main.fio,
      dob: main.dob,
      age: ageOf(main.dob),
      sex: main.sex === 1 ? 'Мужской' : 'Женский',
      phone: s.phone,
      iin: mask(main.iin),
      clinic: bmap.get(main.branch_id)?.short_name || bmap.get(main.branch_id)?.name || '',
      whatsapp: main.send_notice === 1,
    },
    family: family.map((p) => ({ id: p.id, fio: p.fio, dob: p.dob, age: ageOf(p.dob), iin: mask(p.iin) })),
    settings: saved ?? { ...DEFAULTS, address: mydocAddress },
    mydocAddress,
  };
});

/** Сохранение изменяемых полей (в API MyDoc нет метода редактирования пациента — хранятся в БД приложения). */
export const PATCH = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const b = await readJson<Partial<ProfileSettings>>(req);
  const cur = readSettings(s.phone) ?? DEFAULTS;
  const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
  const next: ProfileSettings = {
    email: b.email !== undefined ? str(b.email, 120) : cur.email,
    address: b.address !== undefined ? str(b.address) : cur.address,
    emergencyName: b.emergencyName !== undefined ? str(b.emergencyName, 120) : cur.emergencyName,
    emergencyPhone: b.emergencyPhone !== undefined ? str(b.emergencyPhone, 20).replace(/[^\d+ ()-]/g, '') : cur.emergencyPhone,
    allergies: b.allergies !== undefined ? str(b.allergies, 500) : cur.allergies,
    notifyApp: b.notifyApp !== undefined ? Boolean(b.notifyApp) : cur.notifyApp,
    remindHours: b.remindHours !== undefined ? [2, 24, 48].includes(Number(b.remindHours)) ? Number(b.remindHours) : 24 : cur.remindHours,
  };
  if (next.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(next.email)) throw new HttpError(400, 'Проверьте e-mail');
  run(
    'INSERT INTO profiles (phone, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
    s.phone, JSON.stringify(next), now(),
  );
  return next;
});
