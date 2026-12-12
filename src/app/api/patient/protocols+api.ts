import { handler } from '@/server/http';
import { fetchSeeing, localProtocols, rowsToProtocols } from '@/server/protocols';
import { requireSession } from '@/server/session';

/** Протоколы осмотров и заключения пациента (из MyDoc + созданные врачом в приложении). */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const rows = [];
  for (const id of s.patientIds) rows.push(...(await fetchSeeing({ patient_id: id })));
  const list = [...(await rowsToProtocols(rows)), ...(await localProtocols({ patientIds: s.patientIds }))];
  return list.sort((a, b) => b.createdAt - a.createdAt);
});
