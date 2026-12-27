import { getLang } from './i18n';

const L = {
  ru: {
    months: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
    short: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
    wd: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
  },
  kk: {
    months: ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'],
    short: ['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел'],
    wd: ['жс', 'дс', 'сс', 'ср', 'бс', 'жм', 'сб'],
  },
  en: {
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  },
};
const loc = () => L[getLang()];

const parse = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};

export const fmtDate = (d: string) => {
  const x = parse(d);
  const l = getLang();
  if (l === 'en') return `${loc().months[x.getUTCMonth()]} ${x.getUTCDate()}, ${x.getUTCFullYear()}`;
  if (l === 'kk') return `${x.getUTCFullYear()} ж. ${x.getUTCDate()} ${loc().months[x.getUTCMonth()]}`;
  return `${x.getUTCDate()} ${loc().months[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
};
export const fmtDateShort = (d: string) => {
  const x = parse(d);
  return `${x.getUTCDate()} ${loc().short[x.getUTCMonth()]}`;
};
export const weekday = (d: string) => loc().wd[parse(d).getUTCDay()];
export const dayNum = (d: string) => parse(d).getUTCDate();

export const money = (n: number) => `${Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')} ₸`;

export const fmtPhone = (p: string) => {
  const d = p.replace(/\D/g, '');
  if (d.length !== 11) return p;
  return `+${d[0]} ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}`;
};

/** Маска ввода +7 XXX XXX XX XX: принимает любые цифры, возвращает 10 цифр после 7. */
export const phoneInput = (v: string) => {
  let d = v.replace(/\D/g, '');
  if (d.length > 10 && (d.startsWith('7') || d.startsWith('8'))) d = d.slice(1);
  return d.slice(0, 10);
};
export const phoneMask = (d: string) =>
  [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(' ');

/** YYYY-MM-DD в часовом поясе клиник (Asia/Almaty, UTC+5). */
export const todayKz = (offsetDays = 0) => {
  const d = new Date(Date.now() + 5 * 3600 * 1000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
};
export const addDays = (date: string, n: number) => {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function relative(startTs: number) {
  const diff = startTs - Date.now() / 1000;
  const l = getLang();
  if (diff < 0) return l === 'en' ? 'in progress' : l === 'kk' ? 'қазір жүріп жатыр' : 'идёт сейчас';
  const h = Math.floor(diff / 3600);
  const min = Math.max(1, Math.round(diff / 60));
  const days = Math.round(h / 24);
  if (l === 'en') return h < 1 ? `in ${min} min` : h < 24 ? `in ${h} h` : `in ${days} day${days === 1 ? '' : 's'}`;
  if (l === 'kk') return h < 1 ? `${min} минуттан кейін` : h < 24 ? `${h} сағаттан кейін` : `${days} күннен кейін`;
  if (h < 1) return `через ${min} мин`;
  if (h < 24) return `через ${h} ч`;
  return `через ${days} ${days === 1 ? 'день' : days < 5 ? 'дня' : 'дней'}`;
}

export const initials = (fio: string) =>
  fio
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0] ?? '')
    .join('')
    .toUpperCase();

const plain = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

/** Поиск по словам: каждое слово запроса должно встретиться в тексте, порядок не важен. */
export function matches(text: string, query: string) {
  const t = plain(text);
  return plain(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}
