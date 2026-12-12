import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { almaty } from './appointments';
import { config } from './config';
import { branchMap, userMap } from './directory';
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
  flags: string;
  value: string;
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
}

export interface ProtocolTemplate { id: string; title: string; groups: ProtocolGroup[]; usage: number }

const CHOICE_TYPES = new Set(['select', 'select2', 'radio', 'checkbox']);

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
      if (CHOICE_TYPES.has(type)) field.options = raw2.split('|').map((s) => s.trim()).filter(Boolean);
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
    .filter((r) => r.status !== 0)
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
      };
    });
}

/** Шаблоны извлекаются из существующих протоколов MyDoc: структура, типы полей и варианты сохраняются. */
export async function templates(): Promise<ProtocolTemplate[]> {
  const rows = (await getAllCursor<SeeingRow>('/patientseeing', {}, 10 * 60_000, 5)).filter((r) => r.status !== 0);
  const byTitle = new Map<string, { row: SeeingRow; usage: number }>();
  for (const r of rows.sort((a, b) => b.create_date - a.create_date)) {
    const title = [...r.details].sort((a, b) => a.group_num - b.group_num)[0]?.group_name.trim();
    if (!title) continue;
    const cur = byTitle.get(title);
    if (cur) cur.usage++;
    else byTitle.set(title, { row: r, usage: 1 });
  }
  return Array.from(byTitle.entries())
    .map(([title, { row, usage }]) => ({
      id: crypto.createHash('sha1').update(title).digest('hex').slice(0, 12),
      title,
      usage,
      groups: toGroups(row).map((g) => ({
        ...g,
        fields: g.fields.map((f) => ({
          ...f,
          value: f.type === 'textarea' || f.type === 'input' ? (f.template ?? '') : '',
        })),
      })),
    }))
    .sort((a, b) => a.title.localeCompare(b.title, 'ru'));
}

/* ---------- Протоколы, заполненные в приложении ---------- */

interface StoredProtocol extends Protocol {
  /** Готовый payload в формате MyDoc для отправки, когда появится метод записи осмотра. */
  mydocPayload: { patient_id: number; user_id: number; branch_id: number; create_date: number; details: { group_num: number; group_name: string; data: string }[] };
}

const file = () => path.resolve(process.cwd(), config.dataDir, 'protocols.json');

async function readStore(): Promise<StoredProtocol[]> {
  try {
    return JSON.parse(await fs.readFile(file(), 'utf8'));
  } catch {
    return [];
  }
}

let writeChain: Promise<unknown> = Promise.resolve();

export function saveLocal(p: Omit<Protocol, 'id' | 'source' | 'syncStatus' | 'createdAt' | 'date'>): Promise<Protocol> {
  const job = writeChain.then(async () => {
    const createdAt = Math.floor(Date.now() / 1000);
    const stored: StoredProtocol = {
      ...p,
      id: `app-${createdAt}-${crypto.randomBytes(3).toString('hex')}`,
      source: 'app',
      syncStatus: 'pending_api',
      createdAt,
      date: almaty(createdAt).date,
      mydocPayload: {
        patient_id: p.patientId,
        user_id: p.doctorId,
        branch_id: p.branchId,
        create_date: createdAt,
        details: p.groups.map((g) => ({
          group_num: g.num,
          group_name: g.name,
          data: phpSerialize(
            g.fields.map((f) => [
              f.label,
              f.type,
              CHOICE_TYPES.has(f.type) ? f.options.join('|') : f.type === 'numbers' ? (f.unit ?? '') : (f.template ?? ''),
              String(createdAt),
              f.flags,
              f.type === 'textarea' ? `<p>${f.value.replace(/\n/g, '</p>\n<p>')}</p>` : f.value,
            ]),
          ),
        })),
      },
    };
    const all = await readStore();
    all.push(stored);
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), JSON.stringify(all, null, 2), 'utf8');
    const { mydocPayload: _omit, ...pub } = stored;
    return pub;
  });
  writeChain = job.catch(() => undefined);
  return job;
}

export async function localProtocols(filter: { patientIds: number[]; branchIds?: number[] }): Promise<Protocol[]> {
  const all = await readStore();
  return all
    .filter((p) => filter.patientIds.includes(p.patientId) && (!filter.branchIds || filter.branchIds.includes(p.branchId)))
    .map(({ mydocPayload: _omit, ...pub }) => pub);
}
