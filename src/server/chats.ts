import { all, now, one, run } from './db';
import { HttpError } from './http';
import { doctorOwner, notify, patientOwner } from './notify';
import type { Session } from './session';

/**
 * Чаты: служба поддержки MyDoc (одна на пользователя) и чаты «пациент — врач»,
 * которые появляются после записи на приём. В API MyDoc мессенджера нет — чаты живут в БД приложения.
 */

export interface ChatRow {
  id: number; kind: 'support' | 'doctor'; branch_id: number; patient_phone: string; patient_id: number; patient_name: string;
  doctor_id: number; doctor_name: string; created_at: number;
}
export interface MessageRow {
  id: number; chat_id: number; sender: 'patient' | 'doctor' | 'support' | 'system'; sender_name: string; text: string; created_at: number;
  read_patient: number; read_staff: number;
}

export function ensureSupportChat(phone: string, name: string): ChatRow {
  run(
    `INSERT OR IGNORE INTO chats (kind, branch_id, patient_phone, patient_name, doctor_id, created_at) VALUES ('support', 0, ?, ?, 0, ?)`,
    phone, name, now(),
  );
  const chat = one<ChatRow>(`SELECT * FROM chats WHERE kind = 'support' AND patient_phone = ?`, phone)!;
  const has = one<{ n: number }>('SELECT count(*) AS n FROM messages WHERE chat_id = ?', chat.id);
  if (!has?.n) {
    run(
      `INSERT INTO messages (chat_id, sender, sender_name, text, created_at, read_patient, read_staff) VALUES (?, 'support', 'Служба поддержки', ?, ?, 0, 1)`,
      chat.id,
      'Здравствуйте! Это служба поддержки MyDoc. Поможем с записью, входом, оплатой и документами. Опишите вопрос — ответим в чате.',
      now(),
    );
  }
  return chat;
}

export function ensureDoctorChat(c: {
  branchId: number; patientPhone: string; patientId: number; patientName: string; doctorId: number; doctorName: string;
}): ChatRow {
  run(
    `INSERT OR IGNORE INTO chats (kind, branch_id, patient_phone, patient_id, patient_name, doctor_id, doctor_name, created_at)
     VALUES ('doctor', ?, ?, ?, ?, ?, ?, ?)`,
    c.branchId, c.patientPhone, c.patientId, c.patientName, c.doctorId, c.doctorName, now(),
  );
  return one<ChatRow>(
    `SELECT * FROM chats WHERE kind = 'doctor' AND branch_id = ? AND patient_phone = ? AND doctor_id = ?`,
    c.branchId, c.patientPhone, c.doctorId,
  )!;
}

export function chatById(id: number) {
  return one<ChatRow>('SELECT * FROM chats WHERE id = ?', id);
}

/** Доступ к чату: пациент — по своему телефону, врач — только к своим чатам. */
export function assertChatAccess(chat: ChatRow | undefined, s: Session, as: 'patient' | 'doctor'): ChatRow {
  if (!chat) throw new HttpError(404, 'Чат не найден');
  if (as === 'patient' && chat.patient_phone !== s.phone) throw new HttpError(404, 'Чат не найден');
  if (as === 'doctor' && (chat.kind !== 'doctor' || chat.doctor_id !== s.doctorId)) throw new HttpError(404, 'Чат не найден');
  return chat;
}

export function chatSummary(chat: ChatRow, as: 'patient' | 'doctor') {
  const last = one<MessageRow>('SELECT * FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1', chat.id);
  const unread = one<{ n: number }>(
    `SELECT count(*) AS n FROM messages WHERE chat_id = ? AND ${as === 'patient' ? "read_patient = 0 AND sender <> 'patient'" : "read_staff = 0 AND sender = 'patient'"}`,
    chat.id,
  );
  return {
    id: chat.id,
    kind: chat.kind,
    branchId: chat.branch_id,
    title: chat.kind === 'support' ? 'Служба поддержки' : as === 'patient' ? chat.doctor_name : chat.patient_name,
    patientId: chat.patient_id,
    doctorId: chat.doctor_id,
    lastText: last?.text ?? '',
    lastAt: last?.created_at ?? chat.created_at,
    unread: unread?.n ?? 0,
  };
}

export function messagesOf(chatId: number, afterId = 0) {
  return all<MessageRow>('SELECT * FROM messages WHERE chat_id = ? AND id > ? ORDER BY id ASC LIMIT 300', chatId, afterId).map((m) => ({
    id: m.id,
    sender: m.sender,
    senderName: m.sender_name,
    text: m.text,
    createdAt: m.created_at,
  }));
}

export function markChatRead(chatId: number, as: 'patient' | 'doctor') {
  if (as === 'patient') run(`UPDATE messages SET read_patient = 1 WHERE chat_id = ? AND sender <> 'patient'`, chatId);
  else run(`UPDATE messages SET read_staff = 1 WHERE chat_id = ? AND sender = 'patient'`, chatId);
}

const SUPPORT_FAQ: [RegExp, string][] = [
  [/парол|войти|вход|логин/i, 'Пароль для входа приходит в WhatsApp после первой записи в клинику. Если пароль утерян — напишите номер телефона, и администратор клиники отправит новый.'],
  [/отмен|перенес|перенос/i, 'Отменить или перенести запись можно в разделе «Записи» → выберите запись → «Перенести» или «Отменить». Изменения сразу попадают в расписание клиники.'],
  [/оплат|kaspi|каспи|чек|деньг|плат/i, 'Оплаты и чеки по каждой клинике — в разделе «Финансы». Оплата производится через Kaspi или WebKassa клиники.'],
  [/анализ|результат|заключени|протокол|документ/i, 'Заключения и протоколы врачей появляются в «Медкарте» сразу после приёма. Их можно скачать в PDF.'],
  [/запис|при[её]м|врач/i, 'Записаться можно на главной: «Записаться на приём» → услуга → врач → время. Подтверждение придёт в WhatsApp.'],
];

/** Автоответ поддержки (демо-оператор): FAQ по ключевым словам, иначе — передача администратору. */
export function supportAutoReply(chatId: number, text: string) {
  const hit = SUPPORT_FAQ.find(([re]) => re.test(text));
  const reply = hit
    ? hit[1]
    : 'Спасибо! Передали ваш вопрос администратору — ответим в этом чате в рабочее время (09:00–20:00).';
  run(
    `INSERT INTO messages (chat_id, sender, sender_name, text, created_at, read_patient, read_staff) VALUES (?, 'support', 'Служба поддержки', ?, ?, 0, 1)`,
    chatId, reply, now() + 1,
  );
}

export function postMessage(chat: ChatRow, s: Session, as: 'patient' | 'doctor', text: string) {
  const clean = text.trim().slice(0, 2000);
  if (!clean) throw new HttpError(400, 'Пустое сообщение');
  const name = as === 'patient' ? (chat.patient_name || s.patientName || '') : (s.doctorName ?? '');
  const r = run(
    `INSERT INTO messages (chat_id, sender, sender_name, text, created_at, read_patient, read_staff) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    chat.id, as, name, clean, now(), as === 'patient' ? 1 : 0, as === 'doctor' ? 1 : 0,
  );
  if (chat.kind === 'support') {
    supportAutoReply(chat.id, clean);
  } else if (as === 'patient') {
    notify(doctorOwner(chat.doctor_id), {
      kind: 'chat', title: `Сообщение от пациента ${chat.patient_name}`, body: clean.slice(0, 140), link: `/chat/${chat.id}`, branchId: chat.branch_id,
    });
  } else {
    notify(patientOwner(chat.patient_phone), {
      kind: 'chat', title: `Сообщение от врача ${chat.doctor_name}`, body: clean.slice(0, 140), link: `/chat/${chat.id}`, branchId: chat.branch_id,
    });
  }
  return Number(r.lastInsertRowid);
}
