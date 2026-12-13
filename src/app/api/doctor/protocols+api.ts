import { doctorAccess } from '@/server/access';
import { branchMap, patientById } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { addDays } from '@/server/care-dates';
import { addFollowup } from '@/server/care';
import { notify, patientOwner } from '@/server/notify';
import { saveLocal, templates } from '@/server/protocols';
import { normalizePhone, requireSession } from '@/server/session';

/**
 * Сохранение заполненного протокола. В API MyDoc метод записи осмотра отсутствует (POST → 501),
 * поэтому протокол сохраняется на сервере приложения в формате MyDoc (PHP serialize) со статусом
 * «ожидает API» и сразу виден врачу и пациенту. Структура берётся из шаблона на сервере.
 */
export const POST = handler(async (req) => {
  const s = requireSession(req, 'doctor');
  const b = await readJson<{
    patient_id?: number; branch_id?: number; record_id?: number; template_id?: string; values?: string[][];
    followup?: { days?: number; note?: string; service_id?: number; service_name?: string };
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
  const saved = saveLocal({
    title: tpl.title,
    patientId: b.patient_id,
    doctorId: s.doctorId!,
    doctorName: s.doctorName ?? '',
    branchId: b.branch_id,
    branchName: bmap.get(b.branch_id)?.short_name || bmap.get(b.branch_id)?.name || '',
    recordId: b.record_id,
    groups,
  });
  const patient = await patientById(b.patient_id);
  if (patient?.phone) {
    notify(patientOwner(normalizePhone(patient.phone)), {
      kind: 'protocol', title: 'Новое заключение врача', body: `${tpl.title} · ${s.doctorName ?? ''}`, link: `/protocol/${saved.id}`, branchId: b.branch_id,
    });
  }
  // Контрольный визит: врач назначает срок — пациенту придёт уведомление и напоминание.
  const days = Number(b.followup?.days);
  if (patient?.phone && days >= 1 && days <= 365) {
    addFollowup({
      patient_id: b.patient_id, phone: normalizePhone(patient.phone), branch_id: b.branch_id, doctor_id: s.doctorId!, doctor_name: s.doctorName ?? '',
      service_id: b.followup?.service_id ?? null, service_name: b.followup?.service_name ?? null, due_date: addDays(days),
      note: String(b.followup?.note ?? '').slice(0, 300), protocol_id: saved.id,
    });
  }
  return saved;
});
