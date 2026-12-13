import { transcribe } from '@/server/ai';
import { handler, HttpError } from '@/server/http';
import { requireSession } from '@/server/session';

/** Голосовой ввод: аудио → текст (врач — протоколы, пациент — сообщения). Запись не сохраняется. */
export const POST = handler(async (req) => {
  requireSession(req);
  let form: { get(k: string): unknown };
  try {
    form = (await req.formData()) as unknown as { get(k: string): unknown };
  } catch {
    throw new HttpError(400, 'Не удалось получить запись');
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'Не удалось получить запись');
  const lang = String(form.get('lang') ?? req.headers.get('accept-language') ?? 'ru').slice(0, 2);
  const text = await transcribe(file as Blob, lang, typeof form.get('prompt') === 'string' ? String(form.get('prompt')).slice(0, 500) : undefined);
  if (!text) throw new HttpError(422, 'Речь не распознана — попробуйте ещё раз');
  return { text };
});
