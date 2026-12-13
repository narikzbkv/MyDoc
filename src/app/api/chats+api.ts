import { journalOfPatients } from '@/server/appointments';
import { chatSummary, ensureDoctorChat, ensureSupportChat, type ChatRow } from '@/server/chats';
import { all } from '@/server/db';
import { userMap } from '@/server/directory';
import { handler, query } from '@/server/http';
import { identity } from '@/server/patients';
import { requireSession } from '@/server/session';

/**
 * Список чатов. Пациент: служба поддержки + чаты с врачами, к которым он записан в выбранной клинике
 * (чат появляется после записи). Врач: чаты с пациентами в выбранной клинике.
 */
export const GET = handler(async (req) => {
  const q = query(req);
  const as = q.get('role') === 'doctor' ? 'doctor' : 'patient';
  const branchId = Number(q.get('branch_id')) || 0;
  const s = requireSession(req, as);

  if (as === 'doctor') {
    const rows = all<ChatRow>(
      `SELECT * FROM chats WHERE kind = 'doctor' AND doctor_id = ? ${branchId ? 'AND branch_id = ?' : ''}`,
      ...(branchId ? [s.doctorId!, branchId] : [s.doctorId!]),
    );
    return rows.map((c) => chatSummary(c, 'doctor')).sort((a, b) => b.lastAt - a.lastAt);
  }

  const { main } = await identity(s);
  const support = chatSummary(ensureSupportChat(s.phone, main?.fio ?? s.patientName ?? ''), 'patient');

  // Врачи, к которым есть (не отменённые) записи в этой клинике.
  const rows = (await journalOfPatients(s.patientIds)).filter((r) => r.rec_status !== 0 && (!branchId || r.branch_id === branchId));
  const umap = await userMap();
  const seen = new Set<string>();
  const doctors = [];
  for (const r of rows.sort((a, b) => b.day - a.day)) {
    const key = `${r.branch_id}:${r.master_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const chat = ensureDoctorChat({
      branchId: r.branch_id,
      patientPhone: s.phone,
      patientId: main?.id ?? r.patient_id,
      patientName: main?.fio ?? s.patientName ?? '',
      doctorId: r.master_id,
      doctorName: umap.get(r.master_id)?.fullname ?? `Врач #${r.master_id}`,
    });
    doctors.push(chatSummary(chat, 'patient'));
  }
  return { support, doctors: doctors.sort((a, b) => b.lastAt - a.lastAt) };
});
