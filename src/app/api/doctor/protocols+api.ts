import { doctorAccess } from '@/server/access';
import { branchMap } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { saveLocal, templates } from '@/server/protocols';
import { requireSession } from '@/server/session';

/**
 * Сохранение заполненного протокола. В API MyDoc метод записи осмотра отсутствует (POST → 501),
 * поэтому протокол сохраняется на сервере приложения в формате MyDoc (PHP serialize) со статусом
 * «ожидает API» и сразу виден врачу и пациенту. Структура берётся из шаблона на сервере.
 */
export const POST = handler(async (req) => {
  const s = requireSession(req, 'doctor');
  const b = await readJson<{
    patient_id?: number; branch_id?: number; record_id?: number; template_id?: string; values?: string[][];
  }>(req);
  if (!b.patient_id || !b.branch_id || !b.template_id || !Array.isArray(b.values)) throw new HttpError(400, 'Неполные данные протокола');

  const { branchIds } = await doctorAccess(s, b.patient_id);
  if (!branchIds.includes(b.branch_id)) throw new HttpError(403, 'Нет доступа к этой клинике');

  const tpl = (await templates()).find((t) => t.id === b.template_id);
  if (!tpl) throw new HttpError(404, 'Шаблон не найден');

  let filled = 0;
  const groups = tpl.groups.map((g, gi) => ({
    ...g,
    fields: g.fields.map((f, fi) => {
      const v = String(b.values?.[gi]?.[fi] ?? '').slice(0, 5000);
      if (v.trim() && v.trim() !== (f.template ?? '').trim()) filled++;
      return { ...f, value: v };
    }),
  }));
  if (!filled) throw new HttpError(400, 'Заполните хотя бы одно поле протокола');

  const bmap = await branchMap();
  return saveLocal({
    title: tpl.title,
    patientId: b.patient_id,
    doctorId: s.doctorId!,
    doctorName: s.doctorName ?? '',
    branchId: b.branch_id,
    branchName: bmap.get(b.branch_id)?.short_name || bmap.get(b.branch_id)?.name || '',
    recordId: b.record_id,
    groups,
  });
});
