import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { config } from './config';

/**
 * Локальная БД приложения (SQLite, встроена в Node 22+).
 * Хранит только то, для чего в API MyDoc нет методов: чаты, уведомления,
 * настройки профиля и протоколы, ожидающие метода записи осмотра.
 * Медицинские данные MyDoc (пациенты, записи, протоколы МИС) здесь не дублируются.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('support','doctor')),
  branch_id INTEGER NOT NULL DEFAULT 0,
  patient_phone TEXT NOT NULL,
  patient_id INTEGER NOT NULL DEFAULT 0,
  patient_name TEXT NOT NULL DEFAULT '',
  doctor_id INTEGER NOT NULL DEFAULT 0,
  doctor_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (kind, branch_id, patient_phone, doctor_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('patient','doctor','support','system')),
  sender_name TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_patient INTEGER NOT NULL DEFAULT 0,
  read_staff INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, id);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  role TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  branch_id INTEGER NOT NULL DEFAULT 0,
  dedupe TEXT,
  created_at INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  UNIQUE (phone, role, dedupe)
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(phone, role, id);
CREATE TABLE IF NOT EXISTS profiles (
  phone TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS protocols (
  id TEXT PRIMARY KEY,
  patient_id INTEGER NOT NULL,
  doctor_id INTEGER NOT NULL,
  branch_id INTEGER NOT NULL,
  record_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  mydoc_payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_protocols_patient ON protocols(patient_id);
`;

const g = globalThis as unknown as { __mydocDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (g.__mydocDb) return g.__mydocDb;
  const dir = path.resolve(process.cwd(), config.dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const d = new DatabaseSync(path.join(dir, 'mydoc.db'));
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  d.exec(SCHEMA);
  g.__mydocDb = d;
  return d;
}

export const now = () => Math.floor(Date.now() / 1000);

export type Row = Record<string, string | number | null>;

export function all<T = Row>(sql: string, ...params: (string | number | null)[]): T[] {
  return db().prepare(sql).all(...params) as T[];
}
export function one<T = Row>(sql: string, ...params: (string | number | null)[]): T | undefined {
  return db().prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: (string | number | null)[]) {
  return db().prepare(sql).run(...params);
}
