import { bookingStaff } from '@/server/directory';
import { handler, intParam, query } from '@/server/http';
import { requireSession } from '@/server/session';

export const GET = handler(async (req) => {
  requireSession(req, 'patient');
  const q = query(req);
  const branchId = intParam(q.get('branch_id'), 'branch_id');
  const serviceId = intParam(q.get('service_id'), 'service_id');
  return bookingStaff(branchId, String(serviceId));
});
