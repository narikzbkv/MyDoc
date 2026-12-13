import { journalOfPatients } from './appointments';
import { doctorBranchIds } from './auth';
import { HttpError } from './http';
import type { Session } from './session';

/** Врач видит карточку, только если у пациента есть записи в клиниках, где у врача есть права. */
export async function doctorAccess(s: Session, patientId: number) {
  const branchIds = await doctorBranchIds(s.doctorId!);
  const rows = (await journalOfPatients([patientId])).filter((r) => branchIds.includes(r.branch_id));
  if (!rows.length) throw new HttpError(403, 'Нет доступа: у пациента нет записей в ваших клиниках');
  return { branchIds, rows };
}

export async function requireDoctorBranch(s: Session, branchId: number) {
  const ids = await doctorBranchIds(s.doctorId!);
  if (!ids.includes(branchId)) throw new HttpError(403, 'Нет доступа к этой клинике');
  return ids;
}

export function publicUser(s: Omit<Session, 'exp'>) {
  return {
    phone: s.phone,
    roles: s.roles,
    patientName: s.patientName ?? null,
    doctorName: s.doctorName ?? null,
    doctorId: s.doctorId ?? null,
    manager: Boolean(s.manager),
  };
}
