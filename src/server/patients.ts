import { patientById, patientsByPhone, type Patient } from './directory';
import type { Session } from './session';

/** «01.01.2000» → сортируемое число 20000101. */
const dobKey = (dob: string) => {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dob || '');
  return m ? Number(`${m[3]}${m[2]}${m[1]}`) : 99999999;
};

export function ageOf(dob: string) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dob || '');
  if (!m) return null;
  const now = new Date();
  let a = now.getFullYear() - Number(m[3]);
  if (now.getMonth() + 1 < Number(m[2]) || (now.getMonth() + 1 === Number(m[2]) && now.getDate() < Number(m[1]))) a--;
  return a;
}

/**
 * На один номер WhatsApp в MyDoc могут быть заведены несколько карточек: сам владелец и его дети/родственники.
 * Владелец профиля — самый старший; остальные показываются как члены семьи (их записи и документы доступны владельцу номера).
 */
export async function identity(s: Session): Promise<{ main: Patient | null; family: Patient[]; all: Patient[] }> {
  // Один запрос по телефону вместо запроса на каждую карточку (лимит API — 1 запрос / 2 с).
  let list = (await patientsByPhone(s.phone)).filter((p) => s.patientIds.includes(p.id));
  if (!list.length) {
    list = [];
    for (const id of s.patientIds) {
      const p = await patientById(id);
      if (p) list.push(p);
    }
  }
  const sorted = [...list].sort((a, b) => dobKey(a.dob) - dobKey(b.dob) || a.id - b.id);
  const main = sorted[0] ?? null;
  return { main, family: sorted.slice(1), all: list };
}

export async function patientNames(s: Session) {
  const { all } = await identity(s);
  return new Map(all.map((p) => [p.id, p.fio]));
}
