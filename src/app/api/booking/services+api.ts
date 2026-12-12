import { handler, intParam, query } from '@/server/http';
import { apiGet } from '@/server/mydoc';
import { requireSession } from '@/server/session';

interface BookingServices {
  categories: { id: number; name: string; branch_id: number }[];
  services: {
    id: number; cat_id: number; branch_id: number; name: string; cost: number; minCost: number; maxCost: number;
    duration: number; slots_count: number; first_date: string;
  }[];
}

export const GET = handler(async (req) => {
  requireSession(req, 'patient');
  const branchId = intParam(query(req).get('branch_id'), 'branch_id');
  const r = await apiGet<BookingServices>('/bookingservices', { branch_id: branchId }, 60_000);
  if (!r.IsSuccess || !r.Data) return { categories: [], services: [] };
  return r.Data;
});
