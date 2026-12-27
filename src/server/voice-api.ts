import crypto from 'node:crypto';

import { concludeProtocol, type FillResult, fillProtocol, type NumberCheck } from './ai';
import { BUILTIN_TEMPLATES } from './builtin-templates';
import { config } from './config';
import { handler, HttpError } from './http';
import type { ProtocolField } from './protocols';

/**
 * REST API голосового ввода для внешней МИС (/api/v1/voice). Пока один протокол — УЗИ органов брюшной полости.
 * Документация для интегратора: docs/VOICE_API.md.
 */

// ───────────────────────── Доступ ─────────────────────────

const TOKEN_TTL_SEC = 15 * 60;
const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
/** Префикс отделяет эти токены от сессий приложения: одно нельзя выдать за другое. */
const sign = (payload: string) => crypto.createHmac('sha256', config.sessionSecret).update(`voice-api:${payload}`).digest('base64url');

/** Ключ клиента из заголовка X-Api-Key → имя клиента. Ключ хранится только на сервере МИС. */
export function requireApiKey(req: Request): string {
  if (!config.voiceApiKeys.size) throw new HttpError(503, 'API голосового ввода не настроен: на сервере не задан VOICE_API_KEYS');
  const given = digest(req.headers.get('x-api-key') ?? '');
  for (const [name, key] of config.voiceApiKeys) if (crypto.timingSafeEqual(given, digest(key))) return name;
  throw new HttpError(401, 'Неверный ключ API');
}

/** Короткоживущий токен для браузера врача: страница обращается к API напрямую, не зная ключа. */
export function issueVoiceToken(client: string) {
  const payload = Buffer.from(JSON.stringify({ client, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC })).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, expires_in: TOKEN_TTL_SEC };
}

/** Запрос от сервера МИС (X-Api-Key) или из браузера (Authorization: Bearer <токен>). */
export function requireClient(req: Request): string {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return requireApiKey(req);
  const [payload = '', sig = ''] = auth.slice(7).split('.');
  if (!crypto.timingSafeEqual(digest(sig), digest(sign(payload)))) throw new HttpError(401, 'Неверный токен');
  const t = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { client: string; exp: number };
  if (t.exp < Date.now() / 1000) throw new HttpError(401, 'Срок действия токена истёк');
  // Отозванный ключ закрывает и выданные по нему токены.
  if (!config.voiceApiKeys.has(t.client)) throw new HttpError(401, 'Ключ клиента отозван');
  return t.client;
}

/** Страницы МИС открыты на другом домене: разрешаем только перечисленные в VOICE_API_ORIGINS. */
function cors(req: Request, res: Response): Response {
  const origin = req.headers.get('origin');
  res.headers.set('Vary', 'Origin');
  res.headers.set('Cache-Control', 'no-store');
  if (origin && config.voiceApiOrigins.includes(origin)) {
    res.headers.set('Access-Control-Allow-Origin', origin);
    res.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.headers.set('Access-Control-Max-Age', '86400');
  }
  return res;
}
export const voiceHandler = (fn: Parameters<typeof handler>[0]) => {
  const run = handler(fn);
  return async (req: Request, params: Record<string, string> = {}) => cors(req, await run(req, params));
};
export const preflight = (req: Request) => cors(req, new Response(null, { status: 204 }));

// ───────────────────────── Поля протокола ─────────────────────────

/** Адрес ячейки на странице приёма МИС: data-elmid элемента, data-r / data-c ячейки, data-td_devconst. */
export interface MisTarget { element: string; row: number | null; col: number | null; devconst: string | null }
export interface VoiceField {
  code: string;
  section: string;
  label: string;
  type: 'number' | 'select' | 'multiselect' | 'text';
  unit: string | null;
  options: string[];
  target: MisTarget;
}

/** Код поля, элемент МИС, строка таблицы, код измерения. Порядок — как в шаблоне ABDOMEN (builtin-templates.ts). */
type Row = [code: string, element: string, row: number | null, devconst?: string];
const LAYOUT: Row[][] = [
  [['visualization', '1767520984', null]],
  [
    ['liver.right_lobe', '1790091091', 0, 'M2D_PRAV_DOLYA'],
    ['liver.oblique_vertical', '1790091091', 1, 'M2D_KVR'],
    ['liver.left_lobe', '1790091091', 2, 'M2D_LEVAYA_DOLYA'],
    ['liver.cranio_caudal', '1790091091', 3, 'M2D_KKR'],
    ['liver.caudate_lobe', '1790091091', 4],
    ['liver.contours', '1790091091', 5],
    ['liver.angles', '1790091091', 6],
    ['liver.echogenicity', '1790091091', 7],
    ['liver.echostructure', '1790138801', 0],
    ['liver.focal_changes', '1790138801', 1],
    ['liver.vascular_pattern', '1790091295', 0],
    ['liver.portal_vein', '1790091295', 1, 'M2D_PECHEN_DIAM_VOROTNOY_V'],
    ['liver.common_bile_duct', '1790091295', 2, 'M2D_HOLEDOH'],
    ['liver.hepatic_veins', '1790091295', 3, 'M2D_PECHECHN_VENY'],
    ['liver.hepatic_veins_flow', '1790091295', 4],
    ['liver.bile_ducts', '1790091295', 5],
    ['liver.inferior_vena_cava', '1790091295', 6, 'M2D_NPV'],
    ['liver.abdominal_aorta', '1790091295', 7, 'M2D_BRYUSH_OT_AORTY'],
  ],
  [
    ['gallbladder.visualization', '1790091489', 0],
    ['gallbladder.position', '1790091489', 1],
    ['gallbladder.shape', '1790091489', 2],
    ['gallbladder.length', '1790091489', 4, 'M2D_ZHELCHNYJ_PUZYR_DLINA'],
    ['gallbladder.width', '1790091489', 5, 'M2D_ZHELCHNYJ_PUZYR_SHIRINA'],
    ['gallbladder.wall', '1790091489', 6, 'M2D_ZHELCHNYJ_PUZYR_STENKA'],
    ['gallbladder.contours', '1790091489', 7],
    ['gallbladder.contents', '1790138887', 0],
  ],
  [
    ['pancreas.position', '1790134952', 0],
    ['pancreas.shape', '1790134952', 1],
    ['pancreas.contours', '1790134952', 2],
    ['pancreas.head', '1790134952', 4, 'M2D_PODZHEL_ZHELEZA_GOLOVA'],
    ['pancreas.body', '1790134952', 5, 'M2D_PODZHEL_ZHELEZA_TELO'],
    ['pancreas.tail', '1790134952', 6, 'M2D_PODZHEL_ZHELEZA_HVOST'],
    // Диаметр и состояние протока в МИС записаны в одной ячейке: «мм. не расширен.»
    ['pancreas.duct', '1790134952', 7, 'M2D_PODZHEL_ZHELEZA_PROTOK'],
    ['pancreas.duct_diameter', '1790134952', 7, 'M2D_PODZHEL_ZHELEZA_PROTOK'],
    ['pancreas.echogenicity', '1790134952', 8],
    ['pancreas.echostructure', '1790134952', 9],
  ],
  [
    ['spleen.position', '1790135277', 0],
    ['spleen.shape', '1790135277', 1],
    ['spleen.length', '1790135277', 3, 'M2D_SELEZENKA_DLINA'],
    ['spleen.width', '1790135277', 4, 'M2D_SELEZENKA_SHIRINA'],
    ['spleen.area', '1790135277', 5],
    ['spleen.contours', '1790135277', 6],
    ['spleen.echostructure', '1790135277', 7],
    ['spleen.splenic_vein', '1790135277', 8, 'M2D_SELEZN_VENA'],
    ['free_fluid', '1790136069', 0],
  ],
  [
    ['conclusion.findings', '1790138727', 0],
    ['conclusion.recommendations', '1790138727', 1],
  ],
  [['device', '1790138727', 2]],
];

const TYPE: Record<string, VoiceField['type']> = { numbers: 'number', select2: 'select', checkbox: 'multiselect' };

/** Поля протокола брюшной полости: структура — из шаблона приложения, адреса — из МИС. */
export const ABDOMEN = (() => {
  const tpl = BUILTIN_TEMPLATES.find((t) => t.title.includes('БРЮШНОЙ ПОЛОСТИ'))!;
  const groups = tpl.groups.filter((g) => g.fields.length);
  const fields = groups.flatMap((g, gi) => {
    const rows = LAYOUT[gi];
    if (rows?.length !== g.fields.length) throw new Error(`voice-api: раздел «${g.name}» не совпадает с картой ячеек МИС`);
    return g.fields.map((f: ProtocolField, fi): VoiceField => {
      const [code, element, row, devconst] = rows[fi];
      return {
        code, section: g.name, label: f.label || g.name, type: TYPE[f.type] ?? 'text', unit: f.unit || null, options: f.options,
        target: { element, row, col: row == null ? null : 1, devconst: devconst ?? null },
      };
    });
  });
  return { protocol: 'abdomen', title: tpl.title, mis_template_id: 1059, fields };
})();

export interface VoiceValue extends Omit<VoiceField, 'options'> {
  value: string | number;
  /** Врач должен сверить: распознавания разошлись в числе, вариант шаблона подробнее сказанного (wording), текст составил ИИ (ai_draft). */
  review: { kind: NumberCheck['kind'] | 'wording' | 'ai_draft'; options: string[] } | null;
}

const CONCLUSION = 'conclusion.findings';

/** Диктовка → значения полей и готовый текст ячеек МИС. */
export async function fillAbdomen(text: string, alt: string | null, opts: { conclusion: boolean; onConclude?: () => void }) {
  const r: FillResult = await fillProtocol(
    text,
    ABDOMEN.fields.map((f) => ({
      key: f.code,
      label: f.section === f.label ? f.label : `${f.section} / ${f.label}`,
      type: f.type === 'number' ? 'numbers' : f.type === 'multiselect' ? 'checkbox' : 'select2',
      options: f.options,
      unit: f.unit ?? undefined,
    })),
    'ru',
    alt,
  );
  const checks = new Map((r.checks ?? []).map((c) => [c.key, { kind: c.kind, options: c.options }]));
  const fields: VoiceValue[] = ABDOMEN.fields.flatMap(({ options: _options, ...f }) => {
    const v = r.values[f.code];
    if (v == null || v === '') return [];
    return [{ ...f, value: f.type === 'number' ? Number(v.replace(',', '.')) : v, review: checks.get(f.code) ?? (r.wording[f.code] ? { kind: 'wording' as const, options: [r.wording[f.code]] } : null) }];
  });

  // Заключение: слова врача важнее. Если он его не продиктовал, ИИ составляет черновик по заполненным полям;
  // спорные числа в расчёт не берутся. Сбой не мешает вернуть сами поля.
  let conclusion: { code: string; text: string; basis: string[] } | null = null;
  const target = ABDOMEN.fields.find((f) => f.code === CONCLUSION)!;
  if (opts.conclusion && r.values[CONCLUSION] == null) {
    opts.onConclude?.();
    const data = fields
      .filter((f) => !f.review || f.review.kind === 'wording')
      .map((f) => ({ key: f.code, label: `${f.section} / ${f.label}`, value: String(f.value).replace('.', f.type === 'number' ? ',' : '.'), unit: f.unit ?? undefined }));
    if (r.extra) data.push({ key: 'extra', label: 'Дополнительные данные', value: r.extra, unit: undefined });
    try {
      const c = await concludeProtocol(ABDOMEN.title, data, { label: target.label, type: 'checkbox', options: target.options }, 'ru');
      if (c) {
        conclusion = { code: CONCLUSION, ...c };
        const { options: _options, ...f } = target;
        fields.push({ ...f, value: c.text, review: { kind: 'ai_draft', options: [] } });
      }
    } catch (e) {
      console.error('[voice-api] conclusion failed', (e as Error).message);
    }
  }

  // Несколько полей одной ячейки (вирсунгов проток) складываются в общий текст: сначала размер, затем описание.
  const cells = new Map<string, { target: MisTarget; section: string; label: string; text: string; review: boolean }>();
  for (const f of [...fields].sort((a, b) => Number(b.type === 'number') - Number(a.type === 'number'))) {
    const id = `${f.target.element}:${f.target.row}`;
    const part = f.type === 'number' ? `${String(f.value).replace('.', ',')} ${f.unit ?? ''}.` : String(f.value);
    const c = cells.get(id);
    if (c) {
      c.text += ` ${part}`;
      c.review ||= Boolean(f.review);
    } else cells.set(id, { target: f.target, section: f.section, label: f.label, text: part, review: Boolean(f.review) });
  }

  const brief = (f: VoiceField) => ({ code: f.code, section: f.section, label: f.label });
  return {
    protocol: ABDOMEN.protocol,
    text,
    fields,
    cells: ABDOMEN.fields.flatMap((f) => {
      const id = `${f.target.element}:${f.target.row}`;
      const c = cells.get(id);
      cells.delete(id);
      return c ? [c] : [];
    }),
    /** Черновик заключения от ИИ; null — врач продиктовал своё, данных мало или функция отключена. */
    conclusion,
    extra: r.extra,
    // Число, которое расслышало только контрольное распознавание: в поле не записано, врач решает сам.
    suggestions: ABDOMEN.fields.flatMap((f) => (r.values[f.code] == null && checks.has(f.code) ? [{ ...brief(f), options: checks.get(f.code)!.options }] : [])),
    unplaced: r.unplaced,
    discarded: r.discarded,
    missing: ABDOMEN.fields.filter((f) => r.values[f.code] == null && f.code !== conclusion?.code).map(brief),
    /** false — контрольное распознавание не удалось, числа ничем не подтверждены. */
    verified: r.checks !== null,
  };
}

// ───────────────────────── Задания ─────────────────────────

type VoiceResult = Awaited<ReturnType<typeof fillAbdomen>>;
interface VoiceJob { client: string; at: number; stage: 'transcribing' | 'filling' | 'concluding'; result?: VoiceResult; error?: { status: number; message: string } }

/** Результат живёт час и только в памяти: ни запись, ни текст диктовки на диск не пишутся. */
const TTL_MS = 60 * 60_000;
const MAX_ACTIVE = 10;
const g = globalThis as unknown as { __voiceJobs?: Map<string, VoiceJob> };
const jobs = (g.__voiceJobs ??= new Map());

export function startJob(client: string, run: (stage: (s: VoiceJob['stage']) => void) => Promise<VoiceResult>): string {
  for (const [id, j] of jobs) if (Date.now() - j.at > TTL_MS) jobs.delete(id);
  const active = [...jobs.values()].filter((j) => j.client === client && !j.result && !j.error).length;
  if (active >= MAX_ACTIVE) throw new HttpError(429, 'Слишком много записей обрабатывается одновременно — повторите позже');
  const id = crypto.randomUUID();
  const job: VoiceJob = { client, at: Date.now(), stage: 'transcribing' };
  jobs.set(id, job);
  void run((s) => { job.stage = s; }).then(
    (r) => { job.result = r; },
    (e) => {
      if (!(e instanceof HttpError)) console.error('[voice-api] job failed', (e as Error).message);
      job.error = e instanceof HttpError ? { status: e.status, message: e.message } : { status: 502, message: 'Не удалось обработать запись — попробуйте ещё раз' };
    },
  );
  return id;
}

export function readJob(client: string, id: string) {
  const job = jobs.get(id);
  if (!job || job.client !== client) throw new HttpError(404, 'Задание не найдено или устарело — отправьте запись ещё раз');
  if (job.error) throw new HttpError(job.error.status, job.error.message);
  return job.result ? { status: 'done', result: job.result } : { status: 'processing', stage: job.stage };
}
