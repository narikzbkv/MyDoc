import crypto from 'node:crypto';

import { EXTRA_GROUP } from '@/lib/types';

import { almaty } from './appointments';
import { BUILTIN_TEMPLATES } from './builtin-templates';
import { all, now, one, run } from './db';
import { branchMap, userMap } from './directory';
import { MIS_TEMPLATES } from './mis-templates';
import { getAllCursor } from './mydoc';
import { phpSerialize, phpUnserialize } from './php';

/**
 * Протоколы осмотров MyDoc (/patientseeing). Каждый осмотр — набор групп (details),
 * group_num=1 — заголовок шаблона, в data — поля в формате PHP serialize:
 * [0] подпись, [1] тип поля, [2] варианты/шаблон/единица, [3] timestamp, [4] флаги, [5] значение.
 */

export interface SeeingRow {
  id: number; patient_id: number; user_id: number; create_date: number; status: number; branch_id: number;
  last_update_time: string;
  details: { detail_id: number; group_num: number; group_name: string; data: string }[];
}

export interface ProtocolField {
  label: string;
  type: string;
  options: string[];
  unit?: string;
  template?: string;
  /** Код формулы вычисляемого поля MyDoc (type = calc): 13 — срок по дате последних месячных, 17 — размеры и объём. */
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
  media?: ProtocolMedia[];
}

/** mark — пометка версии бланка в МИС («++ (новый)»): у одного названия бывает несколько версий. */
export interface ProtocolTemplate { id: string; title: string; mark?: string; groups: ProtocolGroup[]; usage: number }

const CHOICE_TYPES = new Set(['select', 'select2', 'radio', 'checkbox']);

export interface ProtocolMedia { url: string; kind: 'image' | 'video' | 'file'; name: string }

const MEDIA_RE = /(?:src|href)\s*=\s*["']([^"']+\.(?:jpe?g|png|webp|gif|bmp|dcm|mp4|mov|webm|avi|pdf))(?:\?[^"']*)?["']/gi;

/**
 * Снимки и видео исследований (УЗИ и др.) берутся из хранилища MyDoc: ссылки внутри протокола осмотра.
 * Отдельного хранилища в приложении нет — показываем то, что опубликовано в МИС, привязанным к протоколу.
 */
export function extractMedia(html: string): ProtocolMedia[] {
  const base = process.env.MYDOC_FILES_BASE || '';
  const out: ProtocolMedia[] = [];
  for (const m of String(html ?? '').matchAll(MEDIA_RE)) {
    let url = m[1];
    if (!/^https?:\/\//i.test(url)) {
      if (!base) continue;
      url = new URL(url.replace(/^\/+/, ''), base.endsWith('/') ? base : `${base}/`).toString();
    }
    if (!url.startsWith('https://')) continue;
    const ext = url.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
    const kind = /mp4|mov|webm|avi/.test(ext) ? 'video' : /pdf|dcm/.test(ext) ? 'file' : 'image';
    if (!out.some((x) => x.url === url)) out.push({ url, kind, name: decodeURIComponent(url.split('/').pop() ?? '') });
  }
  return out;
}

export function htmlToText(html: string) {
  return String(html ?? '')
    .replace(/<\/p>\s*/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * MyDoc дописывает к вариантам поля значение конкретного пациента: «PI - |PI - 1,06». Такой вариант убираем —
 * иначе показатель одного пациента можно выбрать для другого.
 */
function cleanOptions(options: string[]): string[] {
  const shape = (o: string) => o.replace(/\d+(?:[.,]\d+)?/g, '').replace(/[\s.]+/g, ' ').trim().toLowerCase();
  const blanks = new Set(options.filter((o) => !/\d/.test(o)).map(shape));
  return options.filter((o, i) => options.indexOf(o) === i && !(/\d/.test(o) && blanks.has(shape(o))));
}

/** Измерения и даты в формулировке — данные конкретного пациента, другим их предлагать нельзя. */
const PATIENT_DATA = /\d+(?:[.,]\d+)?\s*-?\s*(?:мм|см|мл|гр|уд|%|мм рт)|\b[PR]I\b\s*-?\s*\d|беременност[^.\n]*\d|\d{1,2}\.\d{1,2}\.\d{2,4}/i;

/** Поля одного протокола в разных осмотрах могут отличаться: берём последний осмотр и добавляем недостающие. */
function mergeVersions(versions: ProtocolGroup[][]): ProtocolGroup[] {
  const out = versions[0].map((g) => ({ ...g, fields: [...g.fields] }));
  const id = (f: ProtocolField) => `${f.label}|${f.type}`;
  for (const v of versions.slice(1)) {
    for (const g of v) {
      const mine = out.find((x) => x.name === g.name);
      if (!mine) {
        out.push({ ...g, num: Math.max(...out.map((x) => x.num)) + 1, fields: [...g.fields] });
        continue;
      }
      // Одинаково подписанных полей (или полей без подписи) в разделе может быть несколько — сравниваем количество.
      const count = new Map<string, number>();
      for (const f of mine.fields) count.set(id(f), (count.get(id(f)) ?? 0) + 1);
      const used = new Map<string, number>();
      for (const f of g.fields) {
        const n = (used.get(id(f)) ?? 0) + 1;
        used.set(id(f), n);
        if (n > (count.get(id(f)) ?? 0)) mine.fields.push(f);
      }
    }
  }
  return out;
}

function parseFields(data: string): ProtocolField[] {
  let parsed: unknown;
  try {
    parsed = phpUnserialize(data);
  } catch {
    return [];
  }
  const arr = Array.isArray(parsed) ? parsed : Object.values((parsed as object) ?? {});
  return arr
    .filter((f): f is unknown[] => Array.isArray(f))
    .map((f) => {
      const type = String(f[1] ?? 'input');
      const raw2 = String(f[2] ?? '');
      const field: ProtocolField = {
        label: htmlToText(String(f[0] ?? '')).replace(/\s+/g, ' ').trim(),
        type,
        options: [],
        flags: String(f[4] ?? ''),
        value: type === 'textarea' ? htmlToText(String(f[5] ?? '')) : String(f[5] ?? '').trim(),
      };
      if (CHOICE_TYPES.has(type)) field.options = cleanOptions(raw2.split('|').map((s) => s.trim()).filter(Boolean));
      else if (type === 'calc') field.calc = raw2.trim();
      else if (type === 'numbers') field.unit = raw2.trim();
      else if (type === 'textarea' || type === 'input') field.template = htmlToText(raw2);
      return field;
    });
}

function toGroups(row: SeeingRow): ProtocolGroup[] {
  return [...(row.details || [])]
    .sort((a, b) => a.group_num - b.group_num)
    .map((d) => ({ num: d.group_num, name: d.group_name.trim(), fields: parseFields(d.data) }));
}

export async function fetchSeeing(q: Record<string, number>, ttlMs = 30_000) {
  return getAllCursor<SeeingRow>('/patientseeing', q, ttlMs);
}

export async function rowsToProtocols(rows: SeeingRow[]): Promise<Protocol[]> {
  const [bmap, umap] = await Promise.all([branchMap(), userMap()]);
  return rows
    // По ответу MyDoc: готовое заключение — только status = 1 (остальное — черновики/удалённые).
    .filter((r) => r.status === 1)
    .map((r) => {
      const groups = toGroups(r);
      return {
        id: String(r.id),
        source: 'mydoc' as const,
        syncStatus: 'synced' as const,
        title: groups[0]?.name || 'Осмотр',
        patientId: r.patient_id,
        doctorId: r.user_id,
        doctorName: umap.get(r.user_id)?.fullname ?? `Сотрудник #${r.user_id}`,
        branchId: r.branch_id,
        branchName: bmap.get(r.branch_id)?.short_name || bmap.get(r.branch_id)?.name || '',
        createdAt: r.create_date,
        date: almaty(r.create_date).date,
        groups,
        media: (r.details || []).flatMap((d) => extractMedia(d.data)),
      };
    });
}

/** Шаблоны извлекаются из существующих протоколов MyDoc: структура, типы полей и варианты сохраняются. */
export async function templates(): Promise<ProtocolTemplate[]> {
  const rows = (await getAllCursor<SeeingRow>('/patientseeing', {}, 10 * 60_000, 20)).filter((r) => r.status !== 0);
  const byTitle = new Map<string, { usage: number; all: SeeingRow[] }>();
  for (const r of rows.sort((a, b) => b.create_date - a.create_date)) {
    const title = [...r.details].sort((a, b) => a.group_num - b.group_num)[0]?.group_name.trim();
    if (!title) continue;
    const cur = byTitle.get(title);
    if (cur) {
      cur.usage++;
      cur.all.push(r);
    } else byTitle.set(title, { usage: 1, all: [r] });
  }
  // Частые формулировки врачей по каждому полю — быстрые подсказки при заполнении.
  const phrases = (all: SeeingRow[], groupName: string, label: string) => {
    const freq = new Map<string, number>();
    for (const r of all) {
      for (const g of toGroups(r)) {
        if (g.name !== groupName) continue;
        for (const f of g.fields) {
          const v = (f.value || '').trim();
          if (f.label === label && v && v.length <= 160 && v !== (f.template ?? '').trim() && !PATIENT_DATA.test(v)) freq.set(v, (freq.get(v) ?? 0) + 1);
        }
      }
    }
    return Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([v]) => v);
  };
  const fromMydoc: ProtocolTemplate[] = Array.from(byTitle.entries()).map(([title, { usage, all }]) => ({
    id: templateId(title),
    title,
    usage,
    groups: mergeVersions(all.map(toGroups)).map((g) => ({
      ...g,
      fields: g.fields.map((f) => ({
        ...f,
        value: f.type === 'textarea' || f.type === 'input' ? (f.template ?? '') : '',
        suggestions: f.type === 'textarea' || f.type === 'input' ? phrases(all, g.name, f.label) : [],
      })),
    })),
  }));
  // Встроенные шаблоны клиники — если такого шаблона ещё нет среди осмотров MyDoc.
  const known = new Set(fromMydoc.map((t) => t.title.toLowerCase()));
  const blank = (groups: ProtocolGroup[]) =>
    groups.map((g) => ({ ...g, fields: g.fields.map((f) => ({ ...f, value: f.type === 'textarea' ? (f.template ?? '') : '', suggestions: f.suggestions ?? [] })) }));
  const builtin: ProtocolTemplate[] = BUILTIN_TEMPLATES.filter((t) => !known.has(t.title.toLowerCase())).map((t) => ({
    id: templateId(t.title),
    title: t.title,
    mark: t.mark,
    usage: 0,
    groups: blank(t.groups),
  }));
  // Версии одного бланка идут подряд, новые (с большим номером в МИС) — первыми.
  const mis: ProtocolTemplate[] = [...MIS_TEMPLATES]
    .sort((a, b) => b.id - a.id)
    .map((t) => ({ id: `mis-${t.id}`, title: t.title, mark: t.mark, usage: 0, groups: blank(t.groups) }));
  return [...fromMydoc, ...builtin, ...mis].map(withExtraGroup).sort((a, b) => a.title.localeCompare(b.title, 'ru', { sensitivity: 'base' }));
}

const templateId = (title: string) => crypto.createHash('sha1').update(title).digest('hex').slice(0, 12);

/** В конец любого шаблона — раздел «Дополнительные данные» для сведений, которым нет поля в шаблоне. */
function withExtraGroup(t: ProtocolTemplate): ProtocolTemplate {
  if (t.groups.some((g) => g.name === EXTRA_GROUP)) return t;
  const num = Math.max(0, ...t.groups.map((g) => g.num)) + 1;
  const field: ProtocolField = { label: EXTRA_GROUP, type: 'textarea', options: [], template: '', flags: '1,1', value: '', suggestions: [] };
  return { ...t, groups: [...t.groups, { num, name: EXTRA_GROUP, fields: [field] }] };
}

/* ---------- Протоколы, заполненные в приложении (SQLite) ---------- */

type MydocPayload = {
  patient_id: number; user_id: number; branch_id: number; create_date: number;
  details: { group_num: number; group_name: string; data: string }[];
};

/** Готовый payload в формате MyDoc для отправки, когда появится метод записи осмотра. */
function toPayload(p: Pick<Protocol, 'patientId' | 'doctorId' | 'branchId' | 'groups'>, ts: number): MydocPayload {
  return {
    patient_id: p.patientId,
    user_id: p.doctorId,
    branch_id: p.branchId,
    create_date: ts,
    details: p.groups.map((g) => ({
      group_num: g.num,
      group_name: g.name,
      data: phpSerialize(
        g.fields.map((f) => [
          f.label,
          f.type,
          CHOICE_TYPES.has(f.type) ? f.options.join('|') : f.type === 'numbers' ? (f.unit ?? '') : f.type === 'calc' ? (f.calc ?? '') : (f.template ?? ''),
          String(ts),
          f.flags,
          f.type === 'textarea' ? `<p>${f.value.replace(/\n/g, '</p>\n<p>')}</p>` : f.value,
        ]),
      ),
    })),
  };
}

type NewProtocol = Omit<Protocol, 'id' | 'source' | 'syncStatus' | 'createdAt' | 'date'>;

export function saveLocal(p: NewProtocol): Protocol {
  const createdAt = now();
  const pub: Protocol = {
    ...p,
    id: `app-${createdAt}-${crypto.randomBytes(3).toString('hex')}`,
    source: 'app',
    syncStatus: 'pending_api',
    createdAt,
    date: almaty(createdAt).date,
  };
  run(
    'INSERT INTO protocols (id, patient_id, doctor_id, branch_id, record_id, created_at, updated_at, data, mydoc_payload) VALUES (?,?,?,?,?,?,?,?,?)',
    pub.id, p.patientId, p.doctorId, p.branchId, p.recordId ?? null, createdAt, createdAt, JSON.stringify(pub), JSON.stringify(toPayload(p, createdAt)),
  );
  return pub;
}

/** Редактирование протокола из приложения — только автором-врачом. */
export function updateLocal(id: string, doctorId: number, patch: Pick<Protocol, 'groups' | 'title'>): Protocol | null {
  const row = one<{ data: string; doctor_id: number }>('SELECT data, doctor_id FROM protocols WHERE id = ?', id);
  if (!row || row.doctor_id !== doctorId) return null;
  const prev = JSON.parse(row.data) as Protocol;
  const ts = now();
  const next: Protocol & { updatedAt: number } = { ...prev, ...patch, updatedAt: ts };
  run('UPDATE protocols SET data = ?, mydoc_payload = ?, updated_at = ? WHERE id = ?', JSON.stringify(next), JSON.stringify(toPayload(next, prev.createdAt)), ts, id);
  return next;
}

export function localProtocolById(id: string): Protocol | null {
  const row = one<{ data: string }>('SELECT data FROM protocols WHERE id = ?', id);
  return row ? (JSON.parse(row.data) as Protocol) : null;
}

export async function localProtocols(filter: { patientIds: number[]; branchIds?: number[] }): Promise<Protocol[]> {
  if (!filter.patientIds.length) return [];
  const rows = all<{ data: string; branch_id: number }>(
    `SELECT data, branch_id FROM protocols WHERE patient_id IN (${filter.patientIds.map(() => '?').join(',')}) ORDER BY created_at DESC`,
    ...filter.patientIds,
  );
  return rows.filter((r) => !filter.branchIds || filter.branchIds.includes(r.branch_id)).map((r) => JSON.parse(r.data) as Protocol);
}
