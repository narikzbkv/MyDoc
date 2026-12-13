import { closeFollowup, followupsOfPatient } from '@/server/care';
import { handler, intParam, readJson } from '@/server/http';
import { requireSession } from '@/server/session';

/** Контрольные визиты, назначенные врачом. */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  return followupsOfPatient(s.phone);
});

export const POST = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const b = await readJson<{ id?: number }>(req);
  closeFollowup(s.phone, intParam(String(b.id ?? ''), 'id'));
  return { ok: true };
});
