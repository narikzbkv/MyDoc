import crypto from 'node:crypto';

import { handler, HttpError, query } from '@/server/http';
import { requireSession } from '@/server/session';
import { transcribe, transcribeTwice } from '@/server/speech';

type Result = { text: string; alt: string | null };
type Job = { owner: string; at: number; result?: Result; error?: { status: number; message: string } };

/**
 * Длинная диктовка распознаётся минутами, а OpenAI на таких файлах часто отвечает ошибкой и требует повторов.
 * Держать всё это время открытый запрос с телефона ненадёжно, поэтому запись распознаётся в фоне,
 * а приложение спрашивает результат по номеру задания. Само аудио не сохраняется.
 */
const g = globalThis as unknown as { __sttJobs?: Map<string, Job> };
const jobs = (g.__sttJobs ??= new Map());
const TTL_MS = 60 * 60_000;

/** Голосовой ввод: аудио → текст (врач — протоколы, пациент — сообщения). verify=1 — второе распознавание для сверки чисел. */
export const POST = handler(async (req) => {
  const s = requireSession(req);
  let form: { get(k: string): unknown };
  try {
    form = (await req.formData()) as unknown as { get(k: string): unknown };
  } catch {
    throw new HttpError(400, 'Не удалось получить запись');
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'Не удалось получить запись');
  const lang = String(form.get('lang') ?? req.headers.get('accept-language') ?? 'ru').slice(0, 2);
  const run = async (): Promise<Result> => {
    const r = form.get('verify') === '1' ? await transcribeTwice(file as Blob, lang) : { text: await transcribe(file as Blob, lang), alt: null };
    if (!r.text) throw new HttpError(422, 'Речь не распознана — попробуйте ещё раз');
    return r;
  };
  if (form.get('background') !== '1') return run();

  for (const [id, j] of jobs) if (Date.now() - j.at > TTL_MS) jobs.delete(id);
  const id = crypto.randomUUID();
  const job: Job = { owner: s.phone, at: Date.now() };
  jobs.set(id, job);
  void run().then(
    (r) => { job.result = r; },
    (e) => { job.error = e instanceof HttpError ? { status: e.status, message: e.message } : { status: 502, message: 'Не удалось распознать запись — попробуйте ещё раз' }; },
  );
  return { job: id };
});

/** Результат фонового распознавания: { done: false } или { done: true, text, alt }. */
export const GET = handler(async (req) => {
  const s = requireSession(req);
  const job = jobs.get(query(req).get('job') ?? '');
  if (!job || job.owner !== s.phone) throw new HttpError(404, 'Распознавание прервано — отправьте запись ещё раз');
  // Ошибка хранится данными: задание и этот запрос могут обслуживать разные экземпляры модуля.
  if (job.error) throw new HttpError(job.error.status, job.error.message);
  return job.result ? { done: true, ...job.result } : { done: false };
});
