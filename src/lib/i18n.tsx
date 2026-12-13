import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { DICT } from './i18n-dict';
import { storage } from './storage';

/**
 * Локализация: русский (исходный), казахский, английский.
 * Ключ — русская строка интерфейса. Строки с подстановками задаются шаблоном с {0}, {1}…
 * и распознаются автоматически, поэтому общие компоненты (T, Button, Input…) переводят текст сами.
 * Данные из МИС (ФИО, названия услуг) не переводятся.
 */

export type Lang = 'ru' | 'kk' | 'en';
export const LANGS: { key: Lang; label: string; short: string }[] = [
  { key: 'kk', label: 'Қазақша', short: 'ҚАЗ' },
  { key: 'ru', label: 'Русский', short: 'РУС' },
  { key: 'en', label: 'English', short: 'ENG' },
];

let current: Lang = 'ru';
export const getLang = () => current;

const exact = new Map<string, [string, string]>();
const templates = new Map<string, [string, string]>();
const patterns: { re: RegExp; kk: string; en: string }[] = [];
for (const [ru, tr2] of Object.entries(DICT)) {
  if (/\{\d\}/.test(ru)) {
    const src = ru.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\d)\\?\}/g, '(.+?)');
    patterns.push({ re: new RegExp(`^${src}$`, 's'), kk: tr2[0], en: tr2[1] });
    templates.set(ru, tr2);
  } else {
    exact.set(ru, tr2);
  }
}
const memo: Record<Lang, Map<string, string>> = { ru: new Map(), kk: new Map(), en: new Map() };

const fill = (tpl: string, args: string[]) => tpl.replace(/\{(\d)\}/g, (_, i) => tr(args[Number(i)] ?? ''));

/** Перевод строки интерфейса на текущий язык. Пробелы по краям сохраняются. */
export function tr(s: string, ...args: (string | number)[]): string {
  if (args.length) {
    const t = templates.get(s) ?? exact.get(s);
    const base = current === 'ru' || !t ? s : t[current === 'kk' ? 0 : 1];
    return base.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ''));
  }
  if (current === 'ru' || !s || !/[А-Яа-яЁё]/.test(s)) return s;
  const cached = memo[current].get(s);
  if (cached !== undefined) return cached;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  const core = m[2];
  let out = core;
  const hit = exact.get(core);
  if (hit) out = hit[current === 'kk' ? 0 : 1];
  else {
    for (const p of patterns) {
      const mm = p.re.exec(core);
      if (mm) {
        out = fill(current === 'kk' ? p.kk : p.en, mm.slice(1));
        break;
      }
    }
  }
  const res = `${m[1]}${out}${m[3]}`;
  memo[current].set(s, res);
  return res;
}

interface LangState { lang: Lang; setLang: (l: Lang) => void }
const Ctx = createContext<LangState>({ lang: 'ru', setLang: () => undefined });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(current);
  useEffect(() => {
    void storage.get('lang').then((v) => {
      if (v === 'kk' || v === 'en' || v === 'ru') {
        current = v;
        set(v);
      }
    });
  }, []);
  const setLang = useCallback((l: Lang) => {
    current = l;
    set(l);
    void storage.set('lang', l);
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  // key={lang} — перерисовка всего дерева с новым языком.
  return (
    <Ctx.Provider value={value}>
      <LangKey lang={lang}>{children}</LangKey>
    </Ctx.Provider>
  );
}

function LangKey({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <ReactFragmentKey key={lang}>{children}</ReactFragmentKey>;
}
function ReactFragmentKey({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export const useLang = () => useContext(Ctx);
