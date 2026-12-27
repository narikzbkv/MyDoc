import { journalOfPatients, enrich } from './appointments';
import { CLINICAL_RULES } from './clinical-rules';
import { all, now, run } from './db';
import { apiGet, bookingStaff } from './directory';
import { HttpError } from './http';
import { ageOf, identity } from './patients';
import { fetchSeeing, localProtocols, rowsToProtocols, type Protocol } from './protocols';
import type { Session } from './session';

/** Ключ OpenAI живёт только на сервере (.env.local), в клиентский бандл не попадает. */
export const KEY = () => process.env.OPENAI_API_KEY || '';
const MODEL = () => process.env.OPENAI_MODEL || 'gpt-5.4-mini';
/**
 * Модель для раскладки диктовки по полям протокола. По умолчанию полная gpt-5.4: на реальной диктовке УЗИ
 * лёгкая модель путала поля (воротная вена → другой размер) и признаки соседних органов.
 */
const FILL_MODEL = () => process.env.OPENAI_FILL_MODEL || 'gpt-5.4';

export const aiEnabled = () => Boolean(KEY());

const LANG_NAME: Record<string, string> = { ru: 'русском', kk: 'казахском', en: 'английском' };

/** Запрос к OpenAI с повтором при обрыве сети: долгая диктовка не должна пропадать из-за секундного сбоя. */
async function openai<T>(path: string, init: RequestInit, timeoutMs = 60_000, retries = 2): Promise<T> {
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
      // Временные сбои на стороне OpenAI (500–504, перегрузка) обычно проходят со второй попытки.
      if ((r.status >= 500 || r.status === 429) && retries > 0) {
        await new Promise((ok) => setTimeout(ok, 2000));
        return openai<T>(path, init, timeoutMs, retries - 1);
      }
      throw new HttpError(502, 'Ассистент сейчас не отвечает, попробуйте ещё раз');
    }
    return j;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error('[ai] network error', (e as Error).message, (e as { cause?: { code?: string } }).cause?.code ?? '');
    if (!ctrl.signal.aborted && retries > 0) {
      await new Promise((r) => setTimeout(r, 1500));
      return openai<T>(path, init, timeoutMs, retries - 1);
    }
    throw new HttpError(504, 'Ассистент сейчас не отвечает, попробуйте ещё раз');
  } finally {
    clearTimeout(t);
  }
}

interface ChatCompletion { choices: { message: { content: string | null } }[] }

async function completeJson<T>(messages: unknown[], schema: Record<string, unknown>, name: string, model = MODEL()): Promise<T> {
  const r = await openai<ChatCompletion>('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
    }),
  }, 5 * 60_000);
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

export interface FillField { key: string; label: string; type: string; options: string[]; unit?: string; template?: string }
/** Число, которое два распознавания услышали по-разному или услышало только одно из них. */
export interface NumberCheck {
  key: string;
  /** differs — разные числа; only_second — основное распознавание пропустило; unconfirmed — второе не подтвердило. */
  kind: 'differs' | 'only_second' | 'unconfirmed';
  options: string[];
}
export interface FillResult {
  /** Значения полей: key → значение. */
  values: Record<string, string>;
  /** Медицинские сведения, для которых в шаблоне нет поля, — для раздела «Дополнительные данные». */
  extra: string;
  /** Посторонние фразы, которые не вошли в протокол (команды пациенту, разговоры). */
  discarded: string[];
  /** key полей, которые по диктовке не заполнены. */
  missing: string[];
  /** Результат сверки с контрольным распознаванием; null — сверки не было. */
  checks: NumberCheck[] | null;
  /** Прозвучавшее, но не вошедшее ни в поля, ни в extra: числа и значения, не прошедшие проверку, — врачу. */
  unplaced: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[\d.,=]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Слова стенограммы для сверки цитат: нижний регистр, ё→е, числа с десятичной запятой («1.7» → «1,7»). */
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(\d)\.(\d)/g, '$1,$2')
    .split(/[^a-zа-яәіңғүұқөһ0-9,]+|,(?!\d)|(?<!\d),/i)
    .map((w) => w.trim())
    .filter((w) => w.length > 1 || /\d/.test(w));

/** Основы числительных: врач и распознавание речи могут дать число словами («от пяти до семи миллиметров»). */
const NUMERALS: [RegExp, number][] = [
  [/^(двухсот|двести)/, 200], [/^(трехсот|триста)/, 300], [/^(четырехсот|четыреста)/, 400], [/^(пятисот|пятьсот)/, 500], [/^(сто|ста)$/, 100],
  [/^одиннадцат/, 11], [/^двенадцат/, 12], [/^тринадцат/, 13], [/^четырнадцат/, 14], [/^пятнадцат/, 15],
  [/^шестнадцат/, 16], [/^семнадцат/, 17], [/^восемнадцат/, 18], [/^девятнадцат/, 19],
  [/^двадцат/, 20], [/^тридцат/, 30], [/^сорок/, 40], [/^(пятьдесят|пятидесят)/, 50], [/^(шестьдесят|шестидесят)/, 60],
  [/^(семьдесят|семидесят)/, 70], [/^(восемьдесят|восьмидесят)/, 80], [/^девяност/, 90], [/^десят[ьи]$/, 10],
  [/^(ноль|ноля|нуля)$/, 0], [/^(один|одного|одна|одно|одной)$/, 1], [/^(два|две|двух)$/, 2], [/^(три|трех)$/, 3], [/^(четыре|четырех)$/, 4],
  [/^пят[ьи]$/, 5], [/^шест[ьи]$/, 6], [/^сем[ьи]$/, 7], [/^(восемь|восьми)$/, 8], [/^девят[ьи]$/, 9],
];

/** Дроби словами — цифрами: «двадцать одна целая четыре десятых» → «21,4», «шесть целых восемьдесятых» → «6,8». */
function decimalWords(text: string): string {
  const value = (part: string) => {
    const list = part.toLowerCase().replace(/ё/g, 'е').trim().split(/\s+/);
    // Числительные берём с конца: «мозжечок двадцать одна целая» → 21.
    let from = list.length;
    while (from > 0 && NUMERALS.some(([re]) => re.test(list[from - 1]))) from--;
    const n = spokenNumbers(list.slice(from));
    return n.length === 1 ? { n: n[0], rest: part.trim().split(/\s+/).slice(0, from).join(' ') } : null;
  };
  return text
    .replace(/([а-яё]+)(десятых|сотых)/gi, (m, w: string, d: string) => (NUMERALS.some(([re]) => re.test(w.toLowerCase())) ? `${w} ${d}` : m))
    .replace(/((?:[а-яё]+\s+){1,3})цел(?:ых|ая|ые|ое)\s+((?:[а-яё]+\s+){1,2})(десят(?:ых|ая)|сот(?:ых|ая))/gi, (m, i: string, f: string, d: string) => {
      const a = value(i);
      const b = value(f);
      if (!a || !b || b.rest) return m;
      return `${a.rest ? `${a.rest} ` : ''}${a.n},${/^сот/i.test(d) ? b.n.padStart(2, '0') : b.n}`;
    });
}

/** Числа, сказанные словами, — цифрами: «двадцать три» → 23, «семнадцать с половиной» → 17,5. */
function spokenNumbers(tokens: string[]): string[] {
  const out: string[] = [];
  let cur: number | null = null;
  let last = 0;
  const flush = () => {
    if (cur != null) out.push(String(cur));
    cur = null;
  };
  for (const t of tokens) {
    const n = NUMERALS.find(([re]) => re.test(t))?.[1];
    if (n == null) {
      if (t === 'половиной' && cur != null) out.push(`${cur},5`);
      flush();
    } else {
      // Разряды складываются только по убыванию: «двадцать» + «три», но не «шесть» + «семь».
      if (cur != null && last >= 20 && n > 0 && n < (last >= 100 ? 100 : 10)) cur += n;
      else {
        flush();
        cur = n;
      }
      last = n;
    }
  }
  flush();
  return out;
}

/** Дроби, сказанные без «целых»: «пять и два» → 5,2; «ноль семьдесят один» → 0,71. */
function spokenDecimals(quote: string): string[] {
  const t = quote.toLowerCase().replace(/ё/g, 'е').split(/[^а-я]+/).filter(Boolean);
  const numeral = (w?: string) => w != null && NUMERALS.some(([re]) => re.test(w));
  /** Числительные, идущие подряд от слова i в сторону step. */
  const run = (i: number, step: 1 | -1) => {
    const r: string[] = [];
    for (let k = i; numeral(t[k]); k += step) r.push(t[k]);
    return spokenNumbers(step === 1 ? r : r.reverse());
  };
  const out: string[] = [];
  t.forEach((w, i) => {
    if (w === 'и') {
      const [int, frac] = [run(i - 1, -1).at(-1), run(i + 1, 1)[0]];
      if (int && frac && frac.length <= 2) out.push(`${int},${frac}`);
    } else if (/^ноль$/.test(w)) {
      const frac = run(i + 1, 1)[0];
      if (frac && frac.length <= 2) out.push(`0,${frac}`);
    }
  });
  return out;
}

/** Числа из диктовки, которых нет в готовом протоколе, — с окружающей фразой. Не зависит от ответа ИИ. */
function unplacedNumbers(dictation: string, placed: string): string[] {
  const numbers = (s: string) => s.replace(/(\d)\.(\d)/g, '$1,$2').match(/\d+(?:,\d+)?/g) ?? [];
  // «0,50» и «0,5» — одно и то же число.
  const plain = (n: string) => String(Number(n.replace(',', '.')));
  const have = new Set(numbers(placed).map(plain));
  const out: string[] = [];
  for (const m of dictation.matchAll(/\d+(?:[.,]\d+)?/g)) {
    if (have.has(plain(m[0]))) continue;
    // «4,6 см» в поле с миллиметрами записано как 46.
    const mm = String(Math.round(Number(m[0].replace(',', '.')) * 100) / 10);
    if (have.has(mm) && /^\s*(см|сантиметр)/i.test(dictation.slice(m.index + m[0].length))) continue;
    const before = dictation.slice(Math.max(0, m.index - 45), m.index).replace(/^\S*\s/, '');
    const after = dictation.slice(m.index + m[0].length, m.index + m[0].length + 25).replace(/\s\S*$/, '');
    out.push(`…${before}«${m[0]}»${after}…`.replace(/\s+/g, ' '));
  }
  return out.slice(0, 30);
}

/**
 * Вариант шаблона с пропуском для размера («акустической тенью д.= мм», «размером  мм»): если модель оставила
 * пропуск пустым, а в цитате врача ровно одно число — подставляем его.
 */
function fillBlanks(value: string, quote: string): string {
  const blank = /(д\.\s*=|размером)\s+мм/i;
  if (!blank.test(value)) return value;
  const nums = quote.replace(/(\d)\.(\d)/g, '$1,$2').match(/\d+(?:,\d+)?/g) ?? [];
  return nums.length === 1 ? value.replace(blank, (_m, p: string) => `${p} ${nums[0]} мм`) : value;
}

/** Значение совпадает с вариантом шаблона (в т. ч. вариант с пропусками, куда вставлены продиктованные цифры). */
function matchOption(value: string, options: string[]): string | null {
  // Сначала точное совпадение вместе с цифрами: варианты «1.», «2.», «3.» различаются только ими.
  const exact = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').replace(/[\s.,;]+$/, '').trim();
  const same = options.find((o) => exact(o) === exact(value));
  if (same) return same.trim();
  const digits = (s: string) => s.match(/\d+/g) ?? [];
  const said = new Set(digits(value));
  const v = norm(value);
  for (const o of options) {
    const n = norm(o);
    // Вариант с другими цифрами («2 степени» вместо «3 степени») или из одних цифр — не тот же вариант.
    if (!n || digits(o).some((d) => !said.has(d))) continue;
    if (v === n) return o.trim();
    const head = n.slice(0, Math.min(25, n.length));
    if (head.length >= 12 && v.startsWith(head)) return value.trim();
  }
  return null;
}

/**
 * Раскладывает надиктованный текст по полям шаблона протокола. Диктовка может идти прямо во время
 * исследования: команды пациенту и посторонние разговоры отсеиваются, сведения без поля в шаблоне
 * возвращаются отдельно (extra).
 */
export async function fillProtocol(text: string, fields: FillField[], lang: string, alt?: string | null): Promise<FillResult> {
  if (!alt) return { ...(await fillOnce(text, fields, lang)), checks: null };
  const [main, second] = await Promise.all([
    fillOnce(text, fields, lang),
    fillOnce(alt, fields, lang).catch((e) => {
      console.error('[ai] control fill failed', (e as Error).message);
      return null;
    }),
  ]);
  return { ...main, checks: second ? compareNumbers(main.values, second.values, alt, fields) : null };
}

/** Сверяет числовые поля двух независимых распознаваний. Верное число выбирает врач, а не программа. */
function compareNumbers(a: Record<string, string>, b: Record<string, string>, alt: string, fields: FillField[]): NumberCheck[] {
  const num = (x: string) => Number(x.replace(',', '.'));
  const t = words(decimalWords(alt));
  const heard = new Set([...t, ...spokenNumbers(t)].filter((x) => /^\d/.test(x)).map(num));
  // Дробь словами без «целых»: «четыре и три» — 4,3, «семь два» — 7,2. Только для подтверждения уже найденного числа.
  t.forEach((w, i) => {
    const [p, q] = [spokenNumbers([w])[0], spokenNumbers([t[i + 1] ?? ''])[0]];
    if (p && q && q.length === 1) heard.add(num(`${p},${q}`));
  });
  // Одно и то же продиктованное число, записанное в сантиметрах и миллиметрах, — не расхождение.
  const same = (x: number, y: number) => [1, 10, 0.1].some((k) => Math.abs(x * k - y) < 0.001);
  const out: NumberCheck[] = [];
  for (const f of fields) {
    const x = a[f.key];
    const y = b[f.key];
    if (f.type !== 'numbers') {
      // Размеры часто записаны текстом («длина 95 мм, толщина 47 мм») — сверяем и числа внутри текста.
      if (!x || f.type === 'mkb') continue;
      const inside = (s: string) => (decimalWords(s).replace(/(мм|см|м)\s?[23](?!\d)/gi, '$1').match(/\d+(?:[.,]\d+)?/g) ?? []).map(num);
      const nx = inside(x);
      if (!nx.length || nx.every((n) => heard.has(n) || heard.has(n / 10))) continue;
      const ny = y ? inside(y) : [];
      if (ny.length && [...nx].sort().join() === [...ny].sort().join()) continue;
      out.push(y && ny.length ? { key: f.key, kind: 'differs', options: [x, y] } : { key: f.key, kind: 'unconfirmed', options: [x] });
      continue;
    }
    if (x && y) {
      if (!same(num(x), num(y))) out.push({ key: f.key, kind: 'differs', options: [x, y] });
    } else if (y) out.push({ key: f.key, kind: 'only_second', options: [y] });
    else if (x && !heard.has(num(x)) && !heard.has(num(x) / 10)) out.push({ key: f.key, kind: 'unconfirmed', options: [x] });
  }
  return out;
}

async function fillOnce(source: string, fields: FillField[], lang: string): Promise<Omit<FillResult, 'checks'>> {
  const dictation = decimalWords(source);
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['values', 'extra', 'discarded'],
    properties: {
      values: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['key', 'quote', 'value'],
          properties: {
            key: { type: 'string' },
            quote: { type: 'string', description: 'Дословный фрагмент стенограммы, из которого взято значение' },
            value: { type: 'string' },
          },
        },
      },
      extra: {
        type: 'array',
        description: 'Медицинские сведения, для которых нет поля в шаблоне; пустой массив, если таких нет',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['quote', 'text'],
          properties: {
            quote: { type: 'string', description: 'Дословный фрагмент стенограммы, из которого взяты сведения' },
            text: { type: 'string', description: 'Орган и сведения о нём медицинским стилем, например «Правая почка: 95×55×47 мм»' },
          },
        },
      },
      discarded: { type: 'array', maxItems: 20, items: { type: 'string' }, description: 'Посторонние фразы, не вошедшие в протокол' },
    },
  };
  const describe = (f: FillField) => {
    const kind =
      f.type === 'numbers' ? `число${f.unit ? ` (${f.unit})` : ''}`
      : f.type === 'checkbox' ? 'несколько вариантов'
      : f.options.length ? 'вариант или слова врача'
      : 'текст';
    const extra = f.options.length ? ` | варианты: ${f.options.join(' / ')}` : f.template ? ` | ${f.type === 'numbers' ? 'это' : 'шаблон'}: ${f.template.replace(/\s+/g, ' ')}` : '';
    return `${f.key} | ${f.label} | ${kind}${extra}`;
  };
  const sys = [
    `Ты — медицинский секретарь. Тебе дают стенограмму диктовки врача, часто записанную прямо во время исследования (например, УЗИ). Заполни по ней протокол. Пиши на ${LANG_NAME[lang] ?? 'русском'} языке, медицинским стилем, кратко.`,
    'ОТСЕВ. В стенограмме бывают команды пациенту («вдох», «не дышите», «повернитесь на бок», «одевайтесь»), разговоры, комментарии и пояснения для коллег, повторы и оговорки. Всё, что не является медицинскими данными исследования, в протокол не попадает — перечисли такие фразы в discarded: по одной короткой фразе в элементе, не больше 20.',
    'РАСКЛАДКА. Врач может переходить от органа к органу и возвращаться — относи каждое значение к органу и полю по смыслу. Признаки без названия органа («контуры четкие», «структура неоднородная», «эхоплотность средняя») относятся к органу, о котором врач говорил непосредственно перед ними. Название поля состоит из раздела и подписи («ПЕЧЕНЬ / Левая доля»); число кладётся только в поле с тем же названием (воротная вена → «Диаметр воротной вены», а не другой размер).',
    'ДОКАЗАТЕЛЬНОСТЬ. Для каждого значения в quote приведи дословный фрагмент стенограммы (3–15 слов), где врач это сказал. Нет такого фрагмента — поле НЕ заполняй. Значение по умолчанию, «норма» или единственный вариант без слов врача — нельзя.',
    '• Число: только цифры, десятичная запятая, без единицы; число должно быть в quote. Если для органа названо несколько чисел подряд, раскладывай их по полям размеров этого органа в порядке шаблона: «желчный пузырь 29, 14» → длина 29, ширина 14; «селезенка 95, 44» → длина 95, ширина 44; «левая доля печени 77, 71» → левая доля 77, кранио-каудальный размер 71.',
    '• Один вариант: выбери вариант, совпадающий по смыслу со словами врача (например, «эхоплотность средняя» = «обычная.»), и скопируй его текст дословно. Если в варианте есть пропуски для цифр («размером  мм», «д.= мм»), вставь продиктованные цифры. Если врач сказал противоположное варианту или то, чего нет среди вариантов (например, «структура неоднородная», а вариант только «однородная.»), НЕ выбирай вариант — напиши кратко слова врача («неоднородная.») в это же поле, а не в extra. Поле с вариантом почти всегда содержит только норму, а патологию врач называет своими словами — её место в этом поле: «матка в ретропозиции» → МАТКА / Расположена = «в ретропозиции»; «структура шейки неоднородная за счет включений до 4 мм» → ШЕЙКА МАТКИ / Эхоструктура = «неоднородная за счет включений до 4 мм»; «жидкость определяется до 17 мм» → поле о жидкости = «определяется», размер = 17. «плацента по передней правобоковой стенке» → ПЛАЦЕНТА / Локализация. Признак одного органа не переноси на соседний. «По месячным 41 неделя» → срок по ПДПМ, гестационный возраст = «41 неделя»; срок, названный по размерам плода или по УЗИ, → гестационный возраст по УЗИ. Прежде чем класть сведения в extra, проверь, что подходящего поля действительно нет: каждое названное врачом измерение должно попасть в своё поле или, если поля нет, в extra.',
    'НЕРАЗБОРЧИВО. «…» в стенограмме — место, которое не удалось распознать. Если рядом с числом не слышно, какой это показатель («… 1,37, потому что»), не угадывай поле и не заполняй его. Единицы переводи под поле: «4,6 см» в поле с мм → 46.',
    '• Несколько вариантов: только тексты вариантов, через «; »; в вариантах с пропусками («д.= мм», «размером  мм») обязательно вставь продиктованные цифры («акустической тенью д.= 9 мм»).',
    '• Текст: кратко его словами; шаблон поля подсказывает формат.',
    'Заключение и рекомендации заполняй, только если врач прямо их продиктовал («заключение: …», «рекомендовано …»); не выводи заключение сам из находок.',
    'ДОПОЛНИТЕЛЬНЫЕ ДАННЫЕ. Медицинские сведения исследования, для которых в шаблоне нет поля (другой орган; признак органа из шаблона, которому нет отдельного поля, например «кровоток печени антеградный», «эхоплотность селезенки средняя»; дополнительная находка), запиши в extra — один элемент на орган, с дословной цитатой в quote, медицинским стилем, например «Правая почка: положение типичное, контуры четкие, ровные, размеры 95×55×47 мм…». Не дублируй в extra то, что уже записано в поле, и не пиши о том, чего врач не описал («не описано», «не указано»). Только факты из слов врача: никаких выводов, оценок («расширены», «увеличена») и «заключений по смыслу», если врач этого не произнёс. Если таких сведений нет — пустой массив.',
    'Исправляй очевидные ошибки распознавания терминов (например, «холед» → «холедох», «оханка» → «лоханка», «паренхема» → «паренхима»).',
    '',
    'Поля шаблона (key | название | тип | варианты или шаблон):',
    ...fields.map(describe),
  ].join('\n');
  const out = await completeJson<{ values: { key: string; quote: string; value: string }[]; extra: { quote: string; text: string }[]; discarded: string[] }>(
    [{ role: 'system', content: sys }, { role: 'user', content: dictation.slice(0, 60000) }],
    schema,
    'protocol_fill',
    FILL_MODEL(),
  );
  // Проверка на выдумки: значение принимается, только если его цитата действительно есть в стенограмме.
  const said = words(dictation);
  const saidSet = new Set([...said, ...spokenNumbers(said)]);
  const grounded = (quote: string) => {
    const q = words(quote);
    if (!q.length) return false;
    return q.filter((w) => saidSet.has(w)).length / q.length >= 0.75;
  };
  /** Число принимается, только если оно есть и в диктовке, и в самой цитате; сантиметры можно перевести в мм. */
  const saidIn = (n: string, quote: string) => {
    const w = words(quote);
    const nums = [...w, ...spokenNumbers(w)].filter((x) => /^\d/.test(x) && saidSet.has(x)).map((x) => Number(x.replace(',', '.')));
    const x = Number(n.replace(',', '.'));
    // «Пять и два» — 5,2; «ноль семьдесят один» — 0,71: целая и дробная части названы подряд.
    if (spokenDecimals(quote).includes(n.replace('.', ','))) return true;
    return nums.some((q) => q === x || (/(^|[^а-яё])(см|сантиметр)/i.test(quote) && Math.abs(q * 10 - x) < 0.001));
  };
  const conclusionSaid = /заключени|рекоменд/i.test(dictation);
  const allowed = new Map(fields.map((f) => [f.key, f]));
  const values: Record<string, string> = {};
  // Врач это сказал, но значение не прошло проверку: молча не теряем, а показываем врачу.
  const rejected = new Map<string, string>();
  const reject = (f: FillField, quote: string) => rejected.set(f.key, `${f.label}: «${quote.trim().slice(0, 120)}»`);
  for (const v of out.values ?? []) {
    const f = allowed.get(v.key);
    const raw = String(v.value ?? '').trim();
    if (!f || !raw || !grounded(String(v.quote ?? ''))) continue;
    const quote = String(v.quote ?? '');
    if (/не (описан|указан|назван|упомянут)/i.test(raw)) continue;
    // «Не изменены», «не расширены» — только если в цитате есть отрицание или слова о норме.
    if (f.options.length && /^не\s/i.test(raw) && !/(^|[^а-яё])(не|нет|без)([^а-яё]|$)|норм|отсутств|неизмен|хорош|правильн/i.test(quote)) continue;
    // Коэффициенты (FL/AC, HC/AC, CI) — только если врач назвал сам показатель, а не просто число.
    if (/[A-Z]{2}\/[A-Z]{2}|(^|\s)CI\s/.test(f.label) && !/[a-z]{2}|коэфф|отношен|индекс/i.test(quote)) continue;
    // Модель переписала все варианты сразу («справа / слева») — врач ничего не выбирал.
    if (f.type !== 'checkbox' && f.options.length > 1 && raw.split(/\s*\/\s*/).filter((x) => matchOption(x, f.options)).length > 1 && !matchOption(raw, f.options)) continue;
    if (/заключени|рекоменд/i.test(f.label) && !conclusionSaid) {
      reject(f, quote);
      continue;
    }
    if (f.type === 'numbers') {
      const n = raw.match(/-?\d+(?:[.,]\d+)?/)?.[0].replace('.', ',');
      if (n && saidIn(n, quote)) values[v.key] = n;
      else if (n) reject(f, quote);
    } else if (f.type === 'checkbox' && f.options.length) {
      const picked = raw
        .split(/;\s*/)
        .map((x) => matchOption(x, f.options))
        .filter((x): x is string => Boolean(x))
        .map((x) => fillBlanks(x, String(v.quote ?? '')));
      if (picked.length) values[v.key] = picked.join(', ');
      else reject(f, quote);
    } else if (/[a-z][а-яё]|[а-яё][a-z]/i.test(raw)) {
      // Сбой модели: латиница внутри русского слова («centralьное»). Берём вариант шаблона, прозвучавший в цитате.
      const spoken = f.options.find((o) => norm(String(v.quote ?? '')).includes(norm(o)));
      if (spoken) values[v.key] = spoken.trim();
    } else {
      values[v.key] = fillBlanks(raw, String(v.quote ?? '')).slice(0, 1000);
    }
  }
  const extra = (out.extra ?? [])
    .filter((x) => x.text?.trim() && grounded(String(x.quote ?? '')))
    .map((x) => x.text.trim())
    .join('\n')
    .slice(0, 8000);
  return {
    values,
    extra,
    unplaced: [
      ...[...rejected].filter(([k]) => !(k in values)).map(([, x]) => x),
      ...unplacedNumbers(dictation, `${Object.values(values).join(' ; ')} ; ${extra}`),
    ].slice(0, 30),
    discarded: (out.discarded ?? []).map((x) => String(x).trim()).filter(Boolean).slice(0, 20),
    missing: fields.filter((f) => !(f.key in values)).map((f) => f.key),
  };
}
