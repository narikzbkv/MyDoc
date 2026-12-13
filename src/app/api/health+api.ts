import { one } from '@/server/db';
import { handler } from '@/server/http';

/** Проверка работоспособности BFF и локальной БД. */
export const GET = handler(async () => {
  const r = one<{ n: number }>('SELECT count(*) AS n FROM chats');
  return { ok: true, db: 'sqlite', chats: r?.n ?? 0 };
});
