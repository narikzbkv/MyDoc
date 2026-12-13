import { journalOfPatients } from '@/server/appointments';
import { apiGet, getList, servicesOf } from '@/server/directory';
import { handler, intParam, query } from '@/server/http';
import { requireSession } from '@/server/session';

interface BookingServices {
  categories: { id: number; name: string }[];
  services: { id: number; cat_id: number; name: string; cost: number; minCost: number; maxCost: number; duration: number; slots_count: number; first_date: string }[];
}

/**
 * Мини-каталог услуг клиники для главной: категории и услуги из MyDoc (цены, длительность, описание)
 * + персональные рекомендации по истории посещений пациента. Только услуги с онлайн-записью.
 */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const branchId = intParam(query(req).get('branch_id'), 'branch_id');
  const r = await apiGet<BookingServices>('/bookingservices', { branch_id: branchId }, 60_000);
  const data = r.IsSuccess && r.Data ? r.Data : { categories: [], services: [] };
  const full = new Map((await servicesOf(branchId)).map((x) => [x.id, x as typeof x & { description?: string; is_action?: number }]));

  const services = data.services.map((x) => ({
    id: x.id,
    categoryId: x.cat_id,
    name: x.name,
    cost: x.minCost !== x.maxCost ? x.minCost : x.cost,
    costFrom: x.minCost !== x.maxCost,
    durationMin: Math.round(x.duration / 60),
    firstDate: x.first_date,
    description: (full.get(x.id)?.description ?? '').trim(),
    promo: full.get(x.id)?.is_action === 1,
  }));
  // Услуги без онлайн-записи (полный справочник /services + /servicecategories) — «через регистратуру».
  const online = new Set(services.map((x) => x.id));
  const cats = await getList<{ id: number; name: string }>('/servicecategories', { branch_id: branchId, limit: 100 }, 30 * 60_000);
  const offline = Array.from(full.values())
    .filter((x) => x.status === 1 && !online.has(x.id) && (x as { show_mydoc?: number }).show_mydoc !== 0)
    .map((x) => ({ id: x.id, categoryId: x.cat_id, name: x.onlinename || x.name, cost: Number(x.cost) || 0, durationMin: Math.round((x.duration || 0) / 60) }));
  const allCats = [...data.categories, ...cats.filter((c) => !data.categories.some((d) => d.id === c.id))];
  const categories = allCats
    .map((c) => ({ id: c.id, name: c.name, services: services.filter((x) => x.categoryId === c.id), phoneOnly: offline.filter((x) => x.categoryId === c.id) }))
    .filter((c) => c.services.length || c.phoneOnly.length);

  // Рекомендации: категории, в которых пациент уже наблюдался, затем акции и ближайшие окна.
  const visited = new Map<number, number>();
  for (const row of await journalOfPatients(s.patientIds)) {
    if (row.branch_id !== branchId) continue;
    for (const d of row.details || []) {
      const cat = full.get(d.service_id)?.cat_id;
      if (cat) visited.set(cat, (visited.get(cat) ?? 0) + 1);
    }
  }
  const score = (x: (typeof services)[number]) => (visited.get(x.categoryId) ?? 0) * 10 + (x.promo ? 5 : 0) - (x.firstDate ? Date.parse(x.firstDate) / 8.64e10 : 99);
  const recommended = [...services].sort((a, b) => score(b) - score(a)).slice(0, 6).map((x) => ({
    ...x,
    reason: visited.has(x.categoryId) ? 'Вы наблюдаетесь по этому направлению' : x.promo ? 'Акция клиники' : 'Есть свободное время',
  }));
  return { categories, recommended };
});
