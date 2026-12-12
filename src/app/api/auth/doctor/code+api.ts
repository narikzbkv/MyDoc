import { findDoctor, guardAttempts, issueOtp } from '@/server/auth';
import { config } from '@/server/config';
import { warmUp } from '@/server/directory';
import { handler, HttpError, readJson } from '@/server/http';
import { normalizePhone } from '@/server/session';

/**
 * Запрос одноразового кода врачу. В API MyDoc нет метода отправки сообщения в WhatsApp (Green API
 * настроен внутри МИС), поэтому в демо-режиме код возвращается в ответе и пишется в лог сервера.
 */
export const POST = handler(async (req) => {
  const body = await readJson<{ phone?: string }>(req);
  const phone = normalizePhone(body.phone ?? '');
  guardAttempts(`otp:${phone}`);
  const doctor = await findDoctor(phone);
  if (!doctor) throw new HttpError(404, 'Сотрудник с таким номером не найден в MyDoc');
  const code = issueOtp(phone);
  warmUp(); // пока врач вводит код, прогреваем справочники (лимит API 1 запрос / 2 с)
  return {
    sent: true,
    channel: 'whatsapp',
    demoCode: config.otpDemo ? code : undefined,
    note: config.otpDemo ? 'Демо-режим: код показан в приложении (нет API отправки WhatsApp)' : undefined,
  };
});
