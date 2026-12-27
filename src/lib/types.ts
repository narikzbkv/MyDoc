export type Role = 'patient' | 'doctor';

export interface User {
  phone: string;
  roles: Role[];
  patientName: string | null;
  doctorName: string | null;
  doctorId: number | null;
  manager?: boolean;
}

export interface LoginResult {
  token: string;
  user: User;
  otherRoleAvailable: Role | null;
}

export interface Clinic { id: number; name: string; legalName: string; hasRecords: boolean }

export interface Appointment {
  id: number;
  branchId: number;
  branchName: string;
  patientId: number;
  patientName?: string;
  doctorId: number;
  doctorName: string;
  doctorPosition: string;
  services: { id: number; name: string; cost: number; duration: number; categoryId?: number }[];
  start: number;
  end: number;
  date: string;
  timeFrom: string;
  timeTo: string;
  status: number;
  statusLabel: string;
  cancelled: boolean;
  upcoming: boolean;
  totalCost: number;
  durationMin: number;
}

export interface ProtocolField {
  label: string;
  type: string;
  options: string[];
  unit?: string;
  template?: string;
  calc?: string;
  flags: string;
  value: string;
  suggestions?: string[];
}
export interface ProtocolGroup { num: number; name: string; fields: ProtocolField[] }
export interface Protocol {
  id: string;
  source: 'mydoc' | 'app';
  syncStatus: 'synced' | 'pending_api';
  title: string;
  patientId: number;
  doctorId: number;
  doctorName: string;
  branchId: number;
  branchName: string;
  createdAt: number;
  date: string;
  recordId?: number;
  groups: ProtocolGroup[];
  media?: { url: string; kind: 'image' | 'video' | 'file'; name: string }[];
}
export interface ProtocolTemplate { id: string; title: string; mark?: string; groups: ProtocolGroup[]; usage: number }
/** Шаблон в списке выбора: без полей, только их количество. */
export interface TemplateItem { id: string; title: string; mark?: string; usage: number; fields: number }

/** Число, по которому два распознавания диктовки разошлись, — врач выбирает верное. */
export interface NumberCheck { key: string; kind: 'differs' | 'only_second' | 'unconfirmed'; options: string[] }

/**
 * Раздел, который добавляется в конец любого шаблона: сюда голосовой ввод кладёт медицинские сведения,
 * для которых в шаблоне нет подходящего поля (например, почка в протоколе УЗИ брюшной полости).
 */
export const EXTRA_GROUP = 'Дополнительные данные';

export interface BookingService {
  id: number; cat_id: number; name: string; cost: number; minCost: number; maxCost: number; duration: number;
  slots_count: number; first_date: string;
}
export interface BookingStaff {
  id: number; fullname: string; position: string; photo: string | null; reviews_count: number;
  rating: number | null; duration: number | null; cost: number | null;
}

export interface FinanceBranch {
  branchId: number; branchName: string; paidTotal: number; bonusPaid: number; refunds: number; due: number;
  payments: { id: number; date: string; amount: number; method: string; type: string; cancelled: boolean; recordId: number; hasCheck: boolean }[];
  checks?: { id: number; number: string; date: string; amount: number; refund: boolean; url: string }[];
}

/**
 * Поле, куда пишется заключение по исследованию («УЗ признаки», «Заключение»). Диагноз, рекомендации, аппарат,
 * срок беременности и пороки развития сюда не относятся. null — в шаблоне такого поля нет.
 */
export function conclusionField(groups: ProtocolGroup[]): { gi: number; fi: number } | null {
  const all = groups.flatMap((g, gi) => g.fields.map((f, fi) => ({ gi, fi, group: g.name.trim(), label: f.label.trim(), type: f.type })))
    .filter((x) => !['numbers', 'date', 'datetime', 'mkb', 'calc'].includes(x.type));
  const signs = /^(у[зх][\s-]*)?признаки$/i;
  const hit = all.find((x) => signs.test(x.label)) ?? all.find((x) => /^заключение$/i.test(x.label) || (!x.label && (/^заключение/i.test(x.group) || signs.test(x.group))));
  return hit ? { gi: hit.gi, fi: hit.fi } : null;
}
