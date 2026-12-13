import { kzCountryId, patientsByPhone, patientSourceId } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { apiSend, invalidate } from '@/server/mydoc';
import { markAppAction } from '@/server/care';
import { notify, patientOwner } from '@/server/notify';
import { requireSession } from '@/server/session';

interface CreateResult {
  id: number; day: string; time_from: string; time_to: string; master_id: number; patient_id: number;
  total_cost: number; duration: number;
}

const g = globalThis as unknown as { __bookingIdem?: Map<string, { exp: number; value: Promise<CreateResult> }> };
const idem = (g.__bookingIdem ??= new Map());

/** Создание записи в MyDoc для существующей карточки пациента (сценарий A, cl_id). Повтор с тем же ключом не создаёт дубль. */
export const POST = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const b = await readJson<{
    branch_id?: number; service_id?: number; staff_id?: number; day?: string; time_from?: string; idempotency_key?: string; patient_id?: number;
  }>(req);
  if (!b.branch_id || !b.service_id || !b.staff_id || !b.day || !b.time_from) {
    throw new HttpError(400, 'Не выбраны клиника, услуга, врач или время');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.day) || !/^\d{2}:\d{2}$/.test(b.time_from)) throw new HttpError(400, 'Некорректная дата или время');

  const key = `${s.phone}:${b.patient_id ?? ''}:${b.idempotency_key || `${b.branch_id}:${b.staff_id}:${b.day}:${b.time_from}`}`;
  const now = Date.now();
  for (const [k, v] of idem) if (v.exp < now) idem.delete(k);
  const existing = idem.get(key);
  if (existing) return existing.value;

  const job = (async () => {
    // Карточка пациента: предпочтительно в выбранном филиале, иначе любая его карточка у подписчика.
    const cards = await patientsByPhone(s.phone);
    const own = cards.filter((c) => s.patientIds.includes(c.id));
    // Запись члена семьи: только карточка, привязанная к номеру пользователя.
    if (b.patient_id && !s.patientIds.includes(b.patient_id)) throw new HttpError(403, 'Нет доступа к этой карточке');
    const card = b.patient_id ? own.find((c) => c.id === b.patient_id) : (own.find((c) => c.branch_id === b.branch_id) ?? own[0]);
    if (!card) throw new HttpError(404, 'Карточка пациента не найдена');

    const r = await apiSend<CreateResult>('POST', '/appointments', {
      branch_id: b.branch_id,
      master_id: b.staff_id,
      service_ids: String(b.service_id),
      day: b.day,
      time_from: b.time_from,
      country_id: await kzCountryId(),
      source: await patientSourceId(),
      cl_id: card.id,
    });
    if (!r.IsSuccess || !r.Data) throw new HttpError(409, r.Error || 'Не удалось создать запись');
    markAppAction(r.Data.id);
    invalidate('/journal');
    invalidate('/bookingavailability');
    invalidate('/bookingservices');
    notify(patientOwner(s.phone), {
      kind: 'booking', title: 'Вы записаны на приём', body: `${String(b.day).split('-').reverse().join('.')} в ${b.time_from}. Подтверждение придёт в WhatsApp.`,
      link: `/appointment/${r.Data.id}`, branchId: b.branch_id,
    });
    return r.Data;
  })();
  idem.set(key, { exp: now + 15 * 60_000, value: job });
  try {
    return await job;
  } catch (e) {
    idem.delete(key);
    throw e;
  }
});
