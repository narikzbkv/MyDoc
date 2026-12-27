import { fillProtocol } from '@/server/ai';
import { handler, HttpError, readJson } from '@/server/http';
import { requireSession } from '@/server/session';

/**
 * Врач надиктовал приём целиком — раскладываем текст по полям шаблона протокола.
 * Ответ: values (key → значение), extra (сведения без поля в шаблоне), discarded (отсеянные посторонние
 * фразы), missing (key незаполненных полей), unplaced (прозвучавшие числа, не вошедшие в протокол).
 * Если передан alt (второе, контрольное распознавание той же записи), в checks — числа, которые не совпали.
 */
export const POST = handler(async (req) => {
  requireSession(req, 'doctor');
  const b = await readJson<{
    text?: string;
    alt?: string | null;
    fields?: { key: string; label: string; type: string; options?: string[]; unit?: string; template?: string }[];
  }>(req);
  const text = String(b.text ?? '').trim();
  if (!text) throw new HttpError(400, 'Нет текста диктовки');
  const fields = (b.fields ?? []).slice(0, 450).map((f) => ({
    key: String(f.key),
    label: String(f.label).slice(0, 200),
    type: String(f.type),
    options: (f.options ?? []).map(String).slice(0, 50),
    unit: f.unit ? String(f.unit).slice(0, 20) : undefined,
    template: f.template ? String(f.template).slice(0, 300) : undefined,
  }));
  if (!fields.length) throw new HttpError(400, 'Нет полей шаблона');
  return fillProtocol(text, fields, (req.headers.get('accept-language') ?? 'ru').slice(0, 2), b.alt ? String(b.alt).trim() : null);
});
