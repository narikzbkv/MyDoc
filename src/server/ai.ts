import { journalOfPatients, enrich } from './appointments';
import { CLINICAL_RULES } from './clinical-rules';
import { all, now, run } from './db';
import { apiGet, bookingStaff } from './directory';
import { HttpError } from './http';
import { ageOf, identity } from './patients';
import { fetchSeeing, localProtocols, rowsToProtocols, type Protocol } from './protocols';
import type { Session } from './session';

/** Ключ OpenAI живёт только на сервере (.env.local), в клиентский бандл не попадает. */
const KEY = () => process.env.OPENAI_API_KEY || '';
const MODEL = () => process.env.OPENAI_MODEL || 'gpt-5.4-mini';
const STT_MODEL = () => process.env.OPENAI_STT_MODEL || 'gpt-4o-transcribe';

export const aiEnabled = () => Boolean(KEY());

const LANG_NAME: Record<string, string> = { ru: 'русском', kk: 'казахском', en: 'английском' };

async function openai<T>(path: string, init: RequestInit, timeoutMs = 60_000): Promise<T> {
  if (!aiEnabled()) throw new HttpError(503, 'Ассистент временно недоступен');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`https://api.openai.com/v1${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${KEY()}`, ...(init.headers ?? {}) },
    });
    const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
    if (!r.ok) {
      console.error('[ai] openai error', r.status, j.error?.message);
      throw new HttpError(502, 'Ассистент сейчас не отвечает, попробуйте ещё раз');
    }
    return j;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(504, 'Ассистент сейчас не отвечает, попробуйте ещё раз');
  } finally {
    clearTimeout(t);
  }
}

interface ChatCompletion { choices: { message: { content: string | null } }[] }

async function completeJson<T>(messages: unknown[], schema: Record<string, unknown>, name: string): Promise<T> {
  const r = await openai<ChatCompletion>('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL(),
      messages,
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
    }),
  });
  try {
    return JSON.parse(r.choices[0]?.message.content ?? '{}') as T;
  } catch {
    throw new HttpError(502, 'Ассистент сейчас не отвечает, попробуйте ещё раз');
  }
}

/** Текст протокола для контекста: «Раздел: поле — значение». */
export function protocolText(p: Protocol, max = 1800) {
  const lines = [`${p.date} · ${p.title} · ${p.doctorName}`];
  for (const g of p.groups) {
    const vals = g.fields.filter((f) => f.value.trim()).map((f) => `${f.label}: ${f.value.trim()}${f.unit ? ` ${f.unit}` : ''}`);
    if (vals.length) lines.push(`${g.name ? `[${g.name}] ` : ''}${vals.join('; ')}`);
  }
  const s = lines.join('\n');
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

// ───────────────────────── Ассистент пациента ─────────────────────────

export interface AiAction { kind: 'book'; title: string; serviceId?: number; serviceName?: string; staffId?: number; staffName?: string; q?: string }
export interface AiMessage { id: number; role: 'user' | 'assistant'; text: string; actions: AiAction[]; urgent?: boolean; createdAt: number }

const owner = (s: Session) => `p:${s.phone}`;

export function aiHistory(s: Session, branchId: number): AiMessage[] {
  return all<{ id: number; role: string; text: string; actions: string | null; created_at: number }>(
    'SELECT id, role, text, actions, created_at FROM ai_messages WHERE owner = ? AND branch_id = ? ORDER BY id DESC LIMIT 60',
    owner(s),
    branchId,
  )
    .reverse()
    .map((r) => {
      const extra = r.actions ? (JSON.parse(r.actions) as { actions?: AiAction[]; urgent?: boolean }) : {};
      return { id: r.id, role: r.role as 'user' | 'assistant', text: r.text, actions: extra.actions ?? [], urgent: extra.urgent, createdAt: r.created_at };
    });
}

export function clearAiHistory(s: Session, branchId: number) {
  run('DELETE FROM ai_messages WHERE owner = ? AND branch_id = ?', owner(s), branchId);
}

interface BookingServices {
  services: { id: number; name: string; cost: number; minCost: number; maxCost: number; first_date: string; slots_count: number }[];
}

/** Контекст клиники и пациента: только выбранный филиал и только карточки этого пациента. */
async function patientContext(s: Session, branchId: number) {
  const [{ main, family }, bs, staff, journal] = await Promise.all([
    identity(s),
    apiGet<BookingServices>('/bookingservices', { branch_id: branchId }, 60_000),
    bookingStaff(branchId),
    journalOfPatients(s.patientIds),
  ]);
  const services = (bs.IsSuccess && bs.Data ? bs.Data.services : []).slice(0, 220);
  const rows: Parameters<typeof rowsToProtocols>[0] = [];
  for (const id of s.patientIds) rows.push(...(await fetchSeeing({ patient_id: id })));
  const protocols = [...(await rowsToProtocols(rows)), ...(await localProtocols({ patientIds: s.patientIds }))]
    .filter((p) => p.branchId === branchId)
    .sort((a, b) => b.createdAt - a.createdAt);
  const visits = (await enrich(journal.filter((r) => r.branch_id === branchId))).filter((a) => !a.cancelled).sort((a, b) => b.start - a.start);
  return { main, family, services, staff, protocols, visits };
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'urgent', 'bookings'],
  properties: {
    reply: { type: 'string', description: 'Ответ пациенту, обычный текст без markdown-таблиц, до ~1200 символов' },
    urgent: { type: 'boolean', description: 'true, если есть признаки неотложного состояния' },
    bookings: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['serviceId', 'staffId', 'title'],
        properties: {
          serviceId: { type: ['integer', 'null'], description: 'id услуги из списка услуг клиники' },
          staffId: { type: ['integer', 'null'], description: 'id врача из списка врачей клиники' },
          title: { type: 'string', description: 'Короткая подпись кнопки, например «УЗИ щитовидной железы»' },
        },
      },
    },
  },
} as const;

export async function askAssistant(
  s: Session,
  branchId: number,
  branchName: string,
  lang: string,
  text: string,
  image?: string,
  protocolId?: string,
): Promise<AiMessage[]> {
  const ctx = await patientContext(s, branchId);
  const ref = protocolId ? ctx.protocols.find((p) => p.id === protocolId) : undefined;
  if (protocolId && !ref) throw new HttpError(404, 'Документ не найден');

  const userText = text.trim() || (ref ? 'Объясни, пожалуйста, это заключение простыми словами.' : image ? 'Разбери, пожалуйста, мои анализы на фото.' : '');
  if (!userText) throw new HttpError(400, 'Напишите вопрос');
  if (userText.length > 3000) throw new HttpError(400, 'Слишком длинное сообщение');

  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const age = ctx.main ? ageOf(ctx.main.dob) : null;
  const sys = [
    `Ты — AI-ассистент медицинского приложения MyDoc в клинике «${branchName}». Сегодня ${today}. Отвечай на ${LANG_NAME[lang] ?? 'русском'} языке, тепло, коротко и понятно, без markdown-заголовков и таблиц (можно короткие списки через «•»).`,
    'Что ты умеешь: 1) разбирать результаты анализов и заключения (с фото бланка или из медкарты): объяснить показатели, отметить отклонения от референсов, подсказать, к какому врачу с этим идти; 2) подбирать анализы и обследования под жалобы или цель (чекап, подготовка к беременности, спорт и т. п.) — только показанные по правилам ниже и только из услуг этой клиники; 3) подбирать специалиста по симптомам — только из врачей этой клиники; 4) готовить к приёму: что взять, какие вопросы задать врачу.',
    'Правила: ты не ставишь диагноз и не назначаешь лечение и дозировки — говоришь «возможные причины» и направляешь к врачу. Не выдумывай услуги, цены, врачей и даты — используй только данные ниже. Если в данных нет подходящей услуги — так и скажи и предложи регистратуру.',
    'Если есть признаки неотложного состояния (боль в груди, затруднённое дыхание, признаки инсульта, сильное кровотечение, потеря сознания, высокая температура у младенца, суицидальные мысли и т. п.) — urgent=true и первой строкой на языке ответа: «Это может быть опасно — позвоните 103 или 112».',
    'В bookings клади 0–4 кнопки записи: serviceId из списка услуг и/или staffId из списка врачей (оба могут быть, если врач оказывает услугу). Кнопки показываются под ответом автоматически — не пиши «могу подобрать кнопку», просто клади их в bookings (и к врачу, и на анализы). Цены называй в тенге (₸).',
    '',
    CLINICAL_RULES,
    '',
    `Пациент: ${ctx.main ? `${ctx.main.fio}, ${age ?? '?'} лет, пол ${ctx.main.sex === 1 ? 'мужской' : 'женский'}` : 'нет данных'}${ctx.family.length ? `; на этом номере также: ${ctx.family.map((f) => `${f.fio} (${ageOf(f.dob) ?? '?'} лет)`).join(', ')}` : ''}.`,
    '',
    'Услуги клиники с онлайн-записью (id | название | цена ₸ | ближайшая дата):',
    ...ctx.services.map((x) => `${x.id} | ${x.name} | ${x.minCost !== x.maxCost ? `от ${x.minCost}` : x.cost} | ${x.first_date || '—'}`),
    '',
    'Врачи клиники (id | ФИО | специальность | отзывов):',
    ...ctx.staff.map((d) => `${d.id} | ${d.fullname} | ${d.position || '—'} | ${d.reviews_count ?? 0}`),
    '',
    'Последние визиты пациента в этой клинике:',
    ...(ctx.visits.length ? ctx.visits.slice(0, 10).map((a) => `${a.date} ${a.timeFrom} · ${a.doctorName} · ${a.services.map((x) => x.name).join(', ')} · ${a.statusLabel}`) : ['нет']),
    '',
    'Заключения и протоколы пациента в этой клинике (последние):',
    ...(ctx.protocols.length ? ctx.protocols.slice(0, 6).map((p) => protocolText(p, 1200)) : ['нет']),
  ].join('\n');

  const history = aiHistory(s, branchId).slice(-12).map((m) => ({ role: m.role, content: m.text }));
  const content: unknown[] = [{ type: 'text', text: ref ? `${userText}\n\nДокумент из медкарты:\n${protocolText(ref, 6000)}` : userText }];
  if (image) {
    if (!/^data:image\/(jpeg|jpg|png|webp|heic);base64,/.test(image) || image.length > 8_000_000) throw new HttpError(400, 'Не удалось прочитать фото — попробуйте другое');
    content.push({ type: 'image_url', image_url: { url: image, detail: 'high' } });
  }

  const out = await completeJson<{ reply: string; urgent: boolean; bookings: { serviceId: number | null; staffId: number | null; title: string }[] }>(
    [{ role: 'system', content: sys }, ...history, { role: 'user', content }],
    SCHEMA,
    'assistant_reply',
  );

  // Кнопки — только по реальным id из справочников клиники.
  const svc = new Map(ctx.services.map((x) => [x.id, x]));
  const doc = new Map(ctx.staff.map((d) => [d.id, d]));
  const actions: AiAction[] = [];
  for (const b of out.bookings ?? []) {
    const sv = b.serviceId != null ? svc.get(b.serviceId) : undefined;
    const dc = b.staffId != null ? doc.get(b.staffId) : undefined;
    if (!sv && !dc) continue;
    actions.push({
      kind: 'book',
      title: (b.title || sv?.name || dc?.fullname || '').slice(0, 80),
      ...(sv ? { serviceId: sv.id, serviceName: sv.name } : {}),
      ...(dc ? { staffId: dc.id, staffName: dc.fullname } : {}),
    });
  }

  const shown = ref ? `${userText}\n📄 ${ref.title}, ${ref.date}` : image ? `${userText}\n📷 Фото` : userText;
  const at = now();
  run('INSERT INTO ai_messages (owner, branch_id, role, text, actions, created_at) VALUES (?, ?, ?, ?, NULL, ?)', owner(s), branchId, 'user', shown, at);
  run(
    'INSERT INTO ai_messages (owner, branch_id, role, text, actions, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    owner(s),
    branchId,
    'assistant',
    String(out.reply || '').slice(0, 6000),
    JSON.stringify({ actions, urgent: Boolean(out.urgent) }),
    at,
  );
  return aiHistory(s, branchId).slice(-2);
}

// ───────────────────────── Голос врача ─────────────────────────

/** Распознавание речи (диктовка врача). Аудио не сохраняется. */
export async function transcribe(file: Blob, lang: string, prompt?: string): Promise<string> {
  if (file.size > 25 * 1024 * 1024) throw new HttpError(400, 'Запись слишком длинная');
  const fd = new FormData();
  const type = file.type || 'audio/m4a';
  const ext = /webm/.test(type) ? 'webm' : /wav/.test(type) ? 'wav' : /mpeg|mp3/.test(type) ? 'mp3' : /ogg/.test(type) ? 'ogg' : 'm4a';
  fd.append('file', file, `voice.${ext}`);
  fd.append('model', STT_MODEL());
  if (lang === 'ru' || lang === 'kk' || lang === 'en') fd.append('language', lang);
  fd.append('prompt', prompt || 'Медицинская диктовка врача: жалобы, анамнез, осмотр, диагноз по МКБ-10, назначения, рекомендации.');
  const r = await openai<{ text: string }>('/audio/transcriptions', { method: 'POST', body: fd }, 90_000);
  return (r.text ?? '').trim();
}

/** Раскладывает надиктованный текст по полям шаблона протокола. */
export async function fillProtocol(
  dictation: string,
  fields: { key: string; label: string; type: string; options: string[] }[],
  lang: string,
): Promise<Record<string, string>> {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['values'],
    properties: {
      values: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['key', 'value'],
          properties: { key: { type: 'string' }, value: { type: 'string' } },
        },
      },
    },
  };
  const sys = [
    `Ты помогаешь врачу заполнить протокол приёма по надиктованному тексту. Пиши на ${LANG_NAME[lang] ?? 'русском'} языке, медицинским стилем, кратко, без выдумок.`,
    'Заполняй только поля, для которых в диктовке есть сведения; остальные пропусти. Для полей с вариантами (options) выбирай точно один из вариантов или пропускай. Ничего не добавляй от себя.',
    'Поля шаблона (key | название | тип | варианты):',
    ...fields.map((f) => `${f.key} | ${f.label} | ${f.type}${f.options.length ? ` | ${f.options.join(' / ')}` : ''}`),
  ].join('\n');
  const out = await completeJson<{ values: { key: string; value: string }[] }>(
    [{ role: 'system', content: sys }, { role: 'user', content: dictation.slice(0, 12000) }],
    schema,
    'protocol_fill',
  );
  const allowed = new Map(fields.map((f) => [f.key, f]));
  const res: Record<string, string> = {};
  for (const v of out.values ?? []) {
    const f = allowed.get(v.key);
    if (!f || !v.value.trim()) continue;
    if (f.options.length && !f.options.includes(v.value.trim())) continue;
    res[v.key] = v.value.trim();
  }
  return res;
}
