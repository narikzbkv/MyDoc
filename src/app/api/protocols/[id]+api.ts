import { doctorAccess } from '@/server/access';
import { handler, HttpError, query } from '@/server/http';
import { fetchSeeing, localProtocols, rowsToProtocols, type Protocol } from '@/server/protocols';
import { requireSession } from '@/server/session';

/** Один протокол. Доступ проверяется на сервере: пациент — только свои, врач — пациенты его клиник. */
export const GET = handler(async (req, params) => {
  const as = query(req).get('as') === 'doctor' ? 'doctor' : 'patient';
  const s = requireSession(req, as);
  const id = String(params.id ?? '');
  const patientHint = Number(query(req).get('patient_id')) || 0;

  let protocol: Protocol | undefined;
  if (/^\d+$/.test(id)) {
    protocol = (await rowsToProtocols(await fetchSeeing({ id: Number(id) })))[0];
  } else {
    const ids = as === 'patient' ? s.patientIds : patientHint ? [patientHint] : [];
    protocol = (await localProtocols({ patientIds: ids })).find((p) => p.id === id);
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
