import { HttpError } from '@/server/http';
import { transcribeTwice } from '@/server/speech';
import { ABDOMEN, fillAbdomen, preflight, requireClient, startJob, voiceHandler } from '@/server/voice-api';

export const OPTIONS = preflight;

/** Описание полей протокола: коды, типы, варианты и адреса ячеек в МИС. */
export const GET = voiceHandler(async (req) => {
  requireClient(req);
  return ABDOMEN;
});

/** Запись диктовки (multipart: file, lang, conclusion) → номер задания; результат — GET /api/v1/voice/jobs/{id}. */
export const POST = voiceHandler(async (req) => {
  const client = requireClient(req);
  let form: { get(k: string): unknown };
  try {
    form = (await req.formData()) as unknown as { get(k: string): unknown };
  } catch {
    throw new HttpError(400, 'Ожидается multipart/form-data с полем file');
  }
  const file = form.get('file');
  if (!file || typeof file === 'string' || !(file as Blob).size) throw new HttpError(400, 'Нет записи: поле file пустое');
  const lang = String(form.get('lang') ?? 'ru').slice(0, 2);
  const conclusion = String(form.get('conclusion') ?? '1') !== '0';
  const job = startJob(client, async (stage) => {
    const { text, alt } = await transcribeTwice(file as Blob, lang);
    if (!text) throw new HttpError(422, 'Речь не распознана — попробуйте ещё раз');
    stage('filling');
    return fillAbdomen(text, alt, { conclusion, onConclude: () => stage('concluding') });
  });
  return { job };
});
