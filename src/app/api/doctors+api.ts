import { bookingStaff } from '@/server/directory';
import { handler, intParam, query } from '@/server/http';
import { requireSession } from '@/server/session';

/** Врачи клиники с онлайн-записью — для поиска на главной. */
export const GET = handler(async (req) => {
  requireSession(req, 'patient');
  const branchId = intParam(query(req).get('branch_id'), 'branch_id');
  const list = await bookingStaff(branchId);
  return list.map((d) => ({ id: d.id, fullname: d.fullname, position: d.position, rating: d.rating }));
});
