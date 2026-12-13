import { almaty, enrich, journalOfPatients } from '@/server/appointments';
import { branchMap, cashboxes } from '@/server/directory';
import { handler } from '@/server/http';
import { getAllCursor, getAllPages } from '@/server/mydoc';
import { requireSession } from '@/server/session';

interface PaymentRow {
  id: number; operation_type: string; record_id: number; cash_id: number; client_id: number; money: string;
  status: number; date: number; date_added: number; branch_id: number; check_id: number;
}

interface CheckRow { id: number; parent_id: number; number: string; patient_id: number; money: number; type: number; time: number; url: string; status: number; branch_id: number }

/** Платежи, оплаты бонусами и суммы к оплате — строго раздельно по клиникам. */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const payments: PaymentRow[] = [];
  for (const id of s.patientIds) payments.push(...(await getAllCursor<PaymentRow>('/journalpayments', { client_id: id }, 15_000)));
  const [cash, bmap, appts] = await Promise.all([cashboxes(), branchMap(), enrich(await journalOfPatients(s.patientIds))]);
  const cmap = new Map(cash.map((c) => [c.id, c]));

  const byBranch = new Map<number, {
    branchId: number; branchName: string; paidTotal: number; bonusPaid: number; refunds: number; due: number;
    payments: { id: number; date: string; amount: number; method: string; type: string; cancelled: boolean; recordId: number; hasCheck: boolean }[];
    checks: { id: number; number: string; date: string; amount: number; refund: boolean; url: string }[];
  }>();
  const bucket = (id: number) => {
    let b = byBranch.get(id);
    if (!b) {
      const br = bmap.get(id);
      b = { branchId: id, branchName: br?.short_name || br?.name || `Филиал ${id}`, paidTotal: 0, bonusPaid: 0, refunds: 0, due: 0, payments: [], checks: [] };
      byBranch.set(id, b);
    }
    return b;
  };

  const paidByRecord = new Map<number, number>();
  for (const p of payments) {
    const b = bucket(p.branch_id);
    const amount = Number(p.money) || 0;
    const box = cmap.get(p.cash_id);
    const isBonus = box?.cashtype === 2 || /бонус/i.test(box?.name ?? '');
    const active = p.status === 1;
    if (active && p.operation_type === 'income') {
      b.paidTotal += amount;
      if (isBonus) b.bonusPaid += amount;
      paidByRecord.set(p.record_id, (paidByRecord.get(p.record_id) ?? 0) + amount);
    }
    if (active && p.operation_type === 'refund') b.refunds += amount;
    b.payments.push({
      id: p.id,
      date: almaty(p.date_added || p.date).date,
      amount,
      method: box?.name ?? 'Касса',
      type: p.operation_type,
      cancelled: !active,
      recordId: p.record_id,
      hasCheck: Boolean(p.check_id),
    });
  }
  for (const a of appts.filter((x) => x.upcoming)) {
    const left = a.totalCost - (paidByRecord.get(a.id) ?? 0);
    if (left > 0) bucket(a.branchId).due += left;
  }
  // Фискальные чеки ОФД (/paymentchecks) — со ссылкой на чек в ОФД.
  for (const id of s.patientIds) {
    for (const c of await getAllPages<CheckRow>('/paymentchecks', { patient_id: id, status: 1 }, 60_000, 2)) {
      bucket(c.branch_id).checks.push({
        id: c.id, number: c.number, date: almaty(c.time).date, amount: Number(c.money) || 0, refund: c.type === 3, url: /^https?:\/\//.test(c.url) ? c.url : '',
      });
    }
  }
  for (const b of byBranch.values()) {
    b.payments.sort((x, y) => y.id - x.id);
    b.checks.sort((x, y) => y.id - x.id);
  }
  return Array.from(byBranch.values());
});
