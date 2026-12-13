import { doctorAccess } from '@/server/access';
import { handler, HttpError, query, readJson } from '@/server/http';
import { fetchSeeing, localProtocolById, rowsToProtocols, updateLocal, type Protocol } from '@/server/protocols';
import { requireSession } from '@/server/session';

/** Один протокол. Доступ проверяется на сервере: пациент — только свои, врач — пациенты его клиник. */
export const GET = handler(async (req, params) => {
  const as = query(req).get('as') === 'doctor' ? 'doctor' : 'patient';
  const s = requireSession(req, as);
  const id = String(params.id ?? '');

  let protocol: Protocol | undefined;
  if (/^\d+$/.test(id)) {
    protocol = (await rowsToProtocols(await fetchSeeing({ id: Number(id) })))[0];
  } else {
    protocol = localProtocolById(id) ?? undefined;
  }
  if (!protocol) throw new HttpError(404, 'Протокол не найден');

  if (as === 'patient') {
    if (!s.patientIds.includes(protocol.patientId)) throw new HttpError(404, 'Протокол не найден');
  } else {
    const { branchIds } = await doctorAccess(s, protocol.patientId);
    if (!branchIds.includes(protocol.branchId)) throw new HttpError(403, 'Протокол другой клиники недоступен');
  }
  return protocol;
});

/** Редактирование протокола, созданного в приложении (только автором; протоколы МИС меняются в MyDoc). */
export const PATCH = handler(async (req, params) => {
  const s = requireSession(req, 'doctor');
  const id = String(params.id ?? '');
  const cur = localProtocolById(id);
  if (!cur) throw new HttpError(404, 'Протокол не найден');
  if (cur.doctorId !== s.doctorId) throw new HttpError(403, 'Редактировать протокол может только его автор');
  const { branchIds } = await doctorAccess(s, cur.patientId);
  if (!branchIds.includes(cur.branchId)) throw new HttpError(403, 'Нет доступа к этой клинике');
  const b = await readJson<{ values?: string[][] }>(req);
  if (!Array.isArray(b.values)) throw new HttpError(400, 'Нет данных протокола');
  const groups = cur.groups.map((g, gi) => ({
    ...g,
    fields: g.fields.map((f, fi) => ({ ...f, value: String(b.values?.[gi]?.[fi] ?? f.value).slice(0, 5000) })),
  }));
  const next = updateLocal(id, s.doctorId!, { groups, title: cur.title });
  if (!next) throw new HttpError(404, 'Протокол не найден');
  return next;
});
