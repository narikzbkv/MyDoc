import { HttpError, readJson } from '@/server/http';
import { fillAbdomen, preflight, requireClient, voiceHandler } from '@/server/voice-api';

export const OPTIONS = preflight;

/** Готовый текст диктовки → поля протокола. Для МИС со своим распознаванием речи и для проверки без микрофона. */
export const POST = voiceHandler(async (req) => {
  requireClient(req);
  const { text, conclusion } = await readJson<{ text?: string; conclusion?: boolean }>(req);
  if (typeof text !== 'string' || !text.trim()) throw new HttpError(400, 'Нет текста диктовки: поле text пустое');
  return fillAbdomen(text.trim(), null, { conclusion: conclusion !== false });
});
