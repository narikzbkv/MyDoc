import { fillProtocol } from '@/server/ai';
import { handler, HttpError, readJson } from '@/server/http';
import { requireSession } from '@/server/session';

/** Врач надиктовал приём целиком — раскладываем текст по полям шаблона протокола. */
export const POST = handler(async (req) => {
  requireSession(req, 'doctor');
  const b = await readJson<{ text?: string; fields?: { key: string; label: string; type: string; options?: string[] }[] }>(req);
  const text = String(b.text ?? '').trim();
  if (!text) throw new HttpError(400, 'Нет текста диктовки');
  const fields = (b.fields ?? []).slice(0, 200).map((f) => ({ key: String(f.key), label: String(f.label).slice(0, 200), type: String(f.type), options: (f.options ?? []).map(String).slice(0, 50) }));
  if (!fields.length) throw new HttpError(400, 'Нет полей шаблона');
  return { values: await fillProtocol(text, fields, (req.headers.get('accept-language') ?? 'ru').slice(0, 2)) };
});
