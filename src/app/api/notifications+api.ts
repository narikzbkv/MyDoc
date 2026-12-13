import { enrich, journalOfPatients } from '@/server/appointments';
import { checkWaitlist, remindFollowups, watchJournal } from '@/server/care';
import { one } from '@/server/db';
import { handler, query, readJson } from '@/server/http';
import { doctorOwner, listNotices, markNoticesRead, notify, patientOwner, unreadNotices } from '@/server/notify';
import { requireSession } from '@/server/session';

/**
 * Уведомления в приложении. Для пациента дополнительно формируются напоминания о приёмах
 * в ближайшие 48 часов (по данным журнала MyDoc, без дублей).
 */
export const GET = handler(async (req) => {
  const q = query(req);
  const as = q.get('role') === 'doctor' ? 'doctor' : 'patient';
  const s = requireSession(req, as);
  const branchId = Number(q.get('branch_id')) || undefined;
  const owner = as === 'doctor' ? doctorOwner(s.doctorId!) : patientOwner(s.phone);

  if (as === 'patient' && q.get('count') !== '1') {
    const nowTs = Date.now() / 1000;
    const appts = await enrich(await journalOfPatients(s.patientIds));
    for (const a of appts) {
      if (!a.upcoming || a.start - nowTs > 48 * 3600) continue;
      notify(owner, {
        kind: 'reminder',
        title: `Напоминание: приём ${a.date.split('-').reverse().slice(0, 2).join('.')} в ${a.timeFrom}`,
        body: `${a.services.map((x) => x.name).join(', ')} · ${a.doctorName}. ${a.branchName}`,
        link: `/appointment/${a.id}`,
        branchId: a.branchId,
        dedupe: `remind:${a.id}:${a.start}`,
      });
    }
    // Лист ожидания, контрольные визиты и изменения записей клиникой (журнал изменений MyDoc).
    try {
      await checkWaitlist(s.phone);
      remindFollowups(s.phone);
      await watchJournal(s.phone, s.patientIds, Array.from(new Set(appts.map((a) => a.branchId))));
    } catch (e) {
      console.warn('[care]', (e as Error).message);
    }
  }
  if (q.get('count') === '1') {
    // Непрочитанные сообщения в чатах — для значка в шапке.
    const chat = as === 'doctor'
      ? one<{ n: number }>(`SELECT count(*) AS n FROM messages m JOIN chats c ON c.id = m.chat_id WHERE c.doctor_id = ? AND c.kind = 'doctor' AND m.sender = 'patient' AND m.read_staff = 0`, s.doctorId!)
      : one<{ n: number }>(`SELECT count(*) AS n FROM messages m JOIN chats c ON c.id = m.chat_id WHERE c.patient_phone = ? AND m.sender <> 'patient' AND m.read_patient = 0`, s.phone);
    return { unread: unreadNotices(owner, branchId), chatUnread: chat?.n ?? 0 };
  }
  return { items: listNotices(owner, branchId), unread: unreadNotices(owner, branchId) };
});

export const POST = handler(async (req) => {
  const q = query(req);
  const as = q.get('role') === 'doctor' ? 'doctor' : 'patient';
  const s = requireSession(req, as);
  const b = await readJson<{ ids?: number[] }>(req);
  markNoticesRead(as === 'doctor' ? doctorOwner(s.doctorId!) : patientOwner(s.phone), b.ids);
  return { ok: true };
});
