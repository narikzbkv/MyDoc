import { handler } from '@/server/http';
import { templates } from '@/server/protocols';
import { requireSession } from '@/server/session';

/** Шаблоны протоколов, восстановленные из существующих осмотров MyDoc (структура, типы и варианты полей). */
export const GET = handler(async (req) => {
  requireSession(req, 'doctor');
  return templates();
});
