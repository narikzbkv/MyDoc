import { all, now, one, run } from './db';

/**
 * Центр уведомлений приложения. WhatsApp-уведомления MyDoc (Green API) остаются как есть —
 * их отправляет МИС при записи/переносе/отмене. Здесь — уведомления внутри приложения.
 * Владелец: пациент — `p:<телефон>`, врач — `d:<id сотрудника>`.
 */

export const patientOwner = (phone: string) => `p:${phone}`;
export const doctorOwner = (doctorId: number) => `d:${doctorId}`;

export interface Notice {
  id: number; kind: string; title: string; body: string; link: string | null; branchId: number; createdAt: number; read: boolean;
}

export function notify(
  owner: string,
  n: { kind: string; title: string; body?: string; link?: string; branchId?: number; dedupe?: string; at?: number },
) {
  run(
    `INSERT OR IGNORE INTO notifications (phone, role, kind, title, body, link, branch_id, dedupe, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    owner, owner.slice(0, 1), n.kind, n.title, n.body ?? '', n.link ?? null, n.branchId ?? 0, n.dedupe ?? null, n.at ?? now(),
  );
}

export function listNotices(owner: string, branchId?: number): Notice[] {
  const rows = all<{ id: number; kind: string; title: string; body: string; link: string | null; branch_id: number; created_at: number; read: number }>(
    `SELECT * FROM notifications WHERE phone = ? ${branchId ? 'AND branch_id IN (0, ?)' : ''} ORDER BY created_at DESC, id DESC LIMIT 100`,
    ...(branchId ? [owner, branchId] : [owner]),
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, link: r.link, branchId: r.branch_id, createdAt: r.created_at, read: r.read === 1 }));
}

export function unreadNotices(owner: string, branchId?: number) {
  const r = one<{ n: number }>(
    `SELECT count(*) AS n FROM notifications WHERE phone = ? AND read = 0 ${branchId ? 'AND branch_id IN (0, ?)' : ''}`,
    ...(branchId ? [owner, branchId] : [owner]),
  );
  return r?.n ?? 0;
}

export function markNoticesRead(owner: string, ids?: number[]) {
  if (ids?.length) {
    run(`UPDATE notifications SET read = 1 WHERE phone = ? AND id IN (${ids.map(() => '?').join(',')})`, owner, ...ids);
  } else {
    run('UPDATE notifications SET read = 1 WHERE phone = ?', owner);
  }
}
