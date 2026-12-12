import { publicUser } from '@/server/access';
import { handler } from '@/server/http';
import { requireSession } from '@/server/session';

export const GET = handler(async (req) => publicUser(requireSession(req)));
