import { requireDoctorBranch } from '@/server/access';
import { almaty, todayAlmaty, type JournalRow } from '@/server/appointments';
import { all } from '@/server/db';
import { patientSourceId, userMap } from '@/server/directory';
import { handler, intParam, query } from '@/server/http';
import { getAllCursor } from '@/server/mydoc';
import { requireSession } from '@/server/session';

/**
 * Аналитика по журналу MyDoc за период: загрузка, неявки, отмены, онлайн-записи (reg_from), выручка по услугам.
 * Врач видит свои показатели, руководитель (администратор/директор) — по всем врачам филиала.
 */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'doctor');
  const q = query(req);
  const branchId = intParam(q.get('branch_id'), 'branch_id');
  const days = [7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 30;
  await requireDoctorBranch(s, branchId);

  const scope = s.manager ? 'clinic' : 'doctor';
  const rows = await getAllCursor<JournalRow & { reg_from?: number }>(
    '/journal',
    scope === 'clinic' ? { branch_id: branchId } : { branch_id: branchId, master_id: s.doctorId! },
    60_000,
    10,
  );
  const today = todayAlmaty();
  const from = almaty(Math.floor(Date.now() / 1000) - days * 86400).date;
  const inPeriod = rows.filter((r) => {
    const d = almaty(r.day).date;
    return d >= from && d <= today;
  });
  const online = await patientSourceId();
  const umap = await userMap();

  const metric = (list: typeof inPeriod) => {
    const active = list.filter((r) => r.rec_status !== 0);
    const revenue = active
      .filter((r) => r.status === 2)
      .reduce((m, r) => m + (r.details ?? []).filter((d) => d.detail_status !== 0).reduce((a, d) => a + (Number(d.cost) || 0), 0), 0);
    const minutes = active.reduce((m, r) => m + Math.max(0, (r.timeto - r.timefrom) / 60), 0);
    return {
      total: list.length,
      done: active.filter((r) => r.status === 2).length,
      noShow: active.filter((r) => r.status === 3).length,
      cancelled: list.length - active.length,
      online: list.filter((r) => r.reg_from === online).length,
      hours: Math.round(minutes / 6) / 10,
      revenue,
    };
  };

  const total = metric(inPeriod);
  const byDoctor =
    scope === 'clinic'
      ? Array.from(new Set(inPeriod.map((r) => r.master_id)))
          .map((id) => ({ id, name: umap.get(id)?.fullname ?? `#${id}`, ...metric(inPeriod.filter((r) => r.master_id === id)) }))
          .sort((a, b) => b.total - a.total)
      : [];

  // По дням — для графика загрузки.
  const byDay = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) byDay.set(almaty(Math.floor(Date.now() / 1000) - i * 86400).date, 0);
  for (const r of inPeriod) if (r.rec_status !== 0) byDay.set(almaty(r.day).date, (byDay.get(almaty(r.day).date) ?? 0) + 1);

  // Вклад приложения: подтверждения визитов, анкеты, отзывы (данные приложения).
  const ids = inPeriod.map((r) => r.id);
  const app = ids.length
    ? all<{ c: number; q: number; r: number; avg: number | null }>(
        `SELECT sum(confirm = 'yes') AS c, sum(questionnaire IS NOT NULL) AS q, sum(stars IS NOT NULL) AS r, avg(stars) AS avg
         FROM visits WHERE record_id IN (${ids.map(() => '?').join(',')})`,
        ...ids,
      )[0]
    : { c: 0, q: 0, r: 0, avg: null };

  return {
    scope,
    days,
    total,
    byDoctor,
    byDay: Array.from(byDay.entries()).map(([date, count]) => ({ date, count })),
    app: { confirmed: app.c ?? 0, questionnaires: app.q ?? 0, reviews: app.r ?? 0, rating: app.avg ? Math.round(app.avg * 10) / 10 : null },
  };
});
