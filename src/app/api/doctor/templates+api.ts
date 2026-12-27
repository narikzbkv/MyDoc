import { handler, HttpError } from '@/server/http';
import { templates } from '@/server/protocols';
import { requireSession } from '@/server/session';

/**
 * Шаблоны протоколов: из осмотров MyDoc, встроенные бланки и бланки из кабинета врача МИС.
 * ?list=1 — только названия (их больше сотни, целиком это больше мегабайта), ?id= — один шаблон с полями.
 * Без параметров — все шаблоны с полями: так запрашивают ранее собранные версии приложения.
 */
export const GET = handler(async (req) => {
  requireSession(req, 'doctor');
  const q = new URL(req.url).searchParams;
  const all = await templates();
  const id = q.get('id');
  if (id) {
    const one = all.find((t) => t.id === id);
    if (!one) throw new HttpError(404, 'Шаблон не найден');
    return one;
  }
  if (!q.has('list')) return all;
  return all.map(({ groups, ...t }) => ({ ...t, fields: groups.reduce((n, g) => n + g.fields.length, 0) }));
});
