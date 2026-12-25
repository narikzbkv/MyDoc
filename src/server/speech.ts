import crypto from 'node:crypto';
import https from 'node:https';

import { aiEnabled, KEY } from './ai';
import { type AudioPart, splitAudio } from './audio-split';
import { HttpError } from './http';

/**
 * Распознавание речи. gpt-4o-transcribe на реальных записях УЗИ теряла целые разделы (и отключается 26.02.2027),
 * gpt-transcribe распознала те же записи целиком.
 */
const STT_MODEL = () => process.env.OPENAI_STT_MODEL || 'gpt-transcribe';
/** Второе, контрольное распознавание: другая модель, чтобы ошибки не совпадали с основной. */
const STT_CHECK_MODEL = () => process.env.OPENAI_STT_CHECK_MODEL || 'whisper-1';

/**
 * Распознавание речи (диктовка врача). Аудио не сохраняется. Подсказка (prompt) намеренно не передаётся:
 * с ней модель возвращала текст самой подсказки вместо речи или обрывала запись.
 */
export async function transcribe(file: Blob, lang: string): Promise<string> {
  return transcribeParts(await partsOf(file), lang, STT_MODEL());
}

async function partsOf(file: Blob): Promise<AudioPart[]> {
  if (file.size > 100 * 1024 * 1024) throw new HttpError(400, 'Запись слишком длинная');
  const parts = await splitAudio(Buffer.from(await file.arrayBuffer()), file.type || 'audio/m4a');
  if (parts.some((x) => x.data.length > 25 * 1024 * 1024)) throw new HttpError(400, 'Запись слишком длинная');
  return parts;
}

/** Части распознаются параллельно (не больше трёх сразу) и склеиваются по порядку. */
async function transcribeParts(parts: AudioPart[], lang: string, model: string): Promise<string> {
  const out: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      const i = next++;
      out[i] = await transcribePart(parts[i], lang, model);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, parts.length) }, worker));
  return out.join('\n').trim();
}

async function transcribePart({ data: audio, type }: AudioPart, lang: string, model: string): Promise<string> {
  const ext = /webm/.test(type) ? 'webm' : /wav/.test(type) ? 'wav' : /mpeg|mp3/.test(type) ? 'mp3' : /ogg/.test(type) ? 'ogg' : 'm4a';
  const params: Record<string, string> = { model };
  if (lang === 'ru' || lang === 'kk' || lang === 'en') params.language = lang;
  for (let attempt = 1; ; attempt++) {
    const r = await postAudio(audio, type, `voice.${ext}`, params);
    if (r.status === 200) return (r.json.text ?? '').trim();
    console.error('[ai] transcription failed', model, r.status || 'network', r.json.error?.message ?? '');
    // Обрывы сети и временные сбои OpenAI (на длинных записях — частые) повторяем, остальное — сразу ошибка.
    if ((r.status && r.status < 500 && r.status !== 429) || attempt >= 6) throw new HttpError(502, 'Не удалось распознать запись — попробуйте ещё раз');
    await new Promise((ok) => setTimeout(ok, 2000 * attempt));
  }
}

/**
 * Отправка аудио в OpenAI. Через node:https, а не fetch: при обрыве связи посреди большой записи ошибка сокета
 * у fetch оставалась необработанной и роняла весь сервер. status 0 — сбой сети.
 */
function postAudio(audio: Buffer, type: string, name: string, params: Record<string, string>) {
  return new Promise<{ status: number; json: { text?: string; error?: { message?: string } } }>((resolve) => {
    if (!aiEnabled()) throw new HttpError(503, 'Ассистент временно недоступен');
    const b = `----mydoc${crypto.randomUUID()}`;
    const body = Buffer.concat([
      ...Object.entries(params).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`)),
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
      audio,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const fail = (e: Error) => resolve({ status: 0, json: { error: { message: e.message } } });
    const req = https.request(
      'https://api.openai.com/v1/audio/transcriptions',
      {
        method: 'POST',
        agent: false,
        timeout: 5 * 60_000,
        headers: { Authorization: `Bearer ${KEY()}`, 'Content-Type': `multipart/form-data; boundary=${b}`, 'Content-Length': body.length },
      },
      (res) => {
        const parts: Buffer[] = [];
        res.on('data', (c: Buffer) => parts.push(c));
        res.on('error', fail);
        res.on('end', () => {
          let json = {};
          try {
            json = JSON.parse(Buffer.concat(parts).toString('utf8'));
          } catch {
            // тело ошибки бывает пустым или не JSON — достаточно статуса
          }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    req.on('error', fail);
    req.on('socket', (sock) => sock.on('error', fail));
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.end(body);
  });
}

/**
 * Два независимых распознавания одной диктовки — для сверки чисел. Вторая модель намеренно другая: повтор той же
 * модели повторяет её же ошибки. Если второе распознавание не удалось, диктовка не теряется: alt = null.
 */
export async function transcribeTwice(file: Blob, lang: string): Promise<{ text: string; alt: string | null }> {
  const parts = await partsOf(file);
  const control = transcribeParts(parts, lang, STT_CHECK_MODEL()).catch((e) => {
    console.error('[ai] second transcription failed', (e as Error).message);
    return null;
  });
  const text = await transcribeParts(parts, lang, STT_MODEL());
  // Контрольное распознавание ждём не дольше двух минут после основного — врач не должен стоять из-за него.
  const alt = await Promise.race([control, new Promise<null>((ok) => setTimeout(() => ok(null), 2 * 60_000))]);
  return { text, alt: alt || null };
}
