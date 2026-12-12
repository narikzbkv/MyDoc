import { branchMap, patientById } from '@/server/directory';
import { handler } from '@/server/http';
import { requireSession } from '@/server/session';

const mask = (v: string) => (v && v.length > 4 ? `${'•'.repeat(v.length - 4)}${v.slice(-4)}` : v);

/** Профиль: карточки пациента в MyDoc (ИИН — основной идентификатор, показывается маскированным). */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const bmap = await branchMap();
  const cards = [];
  for (const id of s.patientIds) {
    const p = await patientById(id);
    if (!p) continue;
    cards.push({
      id: p.id,
      fio: p.fio,
      dob: p.dob,
      sex: p.sex === 1 ? 'Мужской' : 'Женский',
      phone: p.phone,
      iin: mask(p.iin),
      address: [p.address, p.flat_num && `кв. ${p.flat_num}`].filter(Boolean).join(', '),
      branchName: bmap.get(p.branch_id)?.short_name || bmap.get(p.branch_id)?.name || '',
      notifications: p.send_notice === 1,
      onlineAccess: p.online_access === 1,
    });
  }
  return { cards };
});
