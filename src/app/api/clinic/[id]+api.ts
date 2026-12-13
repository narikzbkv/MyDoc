import { apiGet } from '@/server/directory';
import { handler, HttpError, intParam } from '@/server/http';
import { requireSession } from '@/server/session';

interface Branch { id: number; name: string; short_name: string; director: string; bin: string }
interface Staff { id: number; fullname: string; position: string; reviews_count: number }

/** «О клинике»: реквизиты филиала (/branches/{id}) и врачи с числом отзывов (/compilereviews). */
export const GET = handler(async (req, params) => {
  requireSession(req);
  const id = intParam(params.id, 'id');
  const b = await apiGet<Branch>(`/branches/${id}`, {}, 30 * 60_000);
  if (!b.IsSuccess || !b.Data) throw new HttpError(404, 'Филиал не найден');
  const st = await apiGet<Staff[]>('/compilereviews', { branch_id: id }, 10 * 60_000);
  const seen = new Set<number>();
  const staff = (st.Data ?? []).filter((x) => !/администратор/i.test(x.position) && !seen.has(x.id) && seen.add(x.id));
  return {
    id: b.Data.id,
    name: b.Data.short_name || b.Data.name,
    legalName: b.Data.name,
    director: b.Data.director,
    bin: b.Data.bin,
    staff: staff.map((x) => ({ id: x.id, fullname: x.fullname, position: x.position, reviews: x.reviews_count })),
  };
});
