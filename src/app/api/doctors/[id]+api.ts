import { appReviews } from '@/server/care';
import { apiGet, bookingStaff } from '@/server/directory';
import { handler, intParam, query } from '@/server/http';
import { requireSession } from '@/server/session';

interface Review { id: number; stars: number; review: string; date_added: string; client_name?: string; status: number }

/** Профиль врача для пациента: рейтинг и отзывы из MyDoc (/reviews) + отзывы из приложения. */
export const GET = handler(async (req, params) => {
  requireSession(req);
  const id = intParam(params.id, 'id');
  const branchId = intParam(query(req).get('branch_id'), 'branch_id');
  const staff = (await bookingStaff(branchId)).find((x) => x.id === id);
  const r = await apiGet<Review[]>('/reviews', { master_id: id, branch_id: branchId, status: 1, limit: 30 }, 10 * 60_000);
  const mis = (r.Data ?? []).map((x) => ({ stars: x.stars, text: x.review, date: x.date_added?.slice(0, 10) ?? '', source: 'mydoc' as const }));
  const app = appReviews(id).map((x) => ({ stars: x.stars, text: x.review, date: new Date(x.review_at * 1000).toISOString().slice(0, 10), source: 'app' as const }));
  const list = [...mis, ...app];
  const avg = list.length ? Math.round((list.reduce((a, x) => a + x.stars, 0) / list.length) * 10) / 10 : (staff?.rating ?? null);
  return { id, fullname: staff?.fullname ?? '', position: staff?.position ?? '', rating: avg, count: list.length, reviews: list.slice(0, 30) };
});
