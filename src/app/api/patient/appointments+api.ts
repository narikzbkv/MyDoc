import { enrich, journalOfPatients } from '@/server/appointments';
import { handler } from '@/server/http';
import { patientNames } from '@/server/patients';
import { requireSession } from '@/server/session';

export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const list = await enrich(await journalOfPatients(s.patientIds), s.patientIds.length > 1 ? await patientNames(s) : undefined);
  return {
    upcoming: list.filter((a) => a.upcoming),
    past: list.filter((a) => !a.upcoming).reverse(),
  };
});
