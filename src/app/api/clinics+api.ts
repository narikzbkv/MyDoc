import { journalOfPatients } from '@/server/appointments';
import { doctorBranchIds } from '@/server/auth';
import { branches } from '@/server/directory';
import { handler, query } from '@/server/http';
import { requireSession } from '@/server/session';

/** Клиники с учётом роли: пациенту — все клиники платформы (с отметкой, где есть его данные), врачу — только доступные. */
export const GET = handler(async (req) => {
  const role = query(req).get('role') === 'doctor' ? 'doctor' : 'patient';
  const s = requireSession(req, role);
  const all = await branches();

  if (role === 'doctor') {
    const ids = await doctorBranchIds(s.doctorId!);
    return all.filter((b) => ids.includes(b.id)).map((b) => ({ id: b.id, name: b.short_name || b.name, legalName: b.name, hasRecords: true }));
  }

  const rows = await journalOfPatients(s.patientIds);
  const withRecords = new Set(rows.map((r) => r.branch_id));
  return all
    .map((b) => ({ id: b.id, name: b.short_name || b.name, legalName: b.name, hasRecords: withRecords.has(b.id) }))
    .sort((a, b) => Number(b.hasRecords) - Number(a.hasRecords));
});
