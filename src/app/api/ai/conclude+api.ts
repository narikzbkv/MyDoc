import { concludeProtocol } from '@/server/ai';
import { handler, HttpError, readJson } from '@/server/http';
import { requireSession } from '@/server/session';

/**
 * Черновик заключения по заполненным полям протокола. Ничего не сохраняет: врач правит текст и сохраняет протокол сам.
 * Ответ: { conclusion: { text, basis } | null } — null, если данных для заключения недостаточно.
 */
export const POST = handler(async (req) => {
  requireSession(req, 'doctor');
  const b = await readJson<{
    title?: string;
    fields?: { key: string; label: string; value: string; unit?: string }[];
    target?: { label?: string; type?: string; options?: string[] };
  }>(req);
  const fields = (b.fields ?? []).slice(0, 450).map((f) => ({
    key: String(f.key),
    label: String(f.label).slice(0, 200),
    value: String(f.value ?? '').trim().slice(0, 1500),
    unit: f.unit ? String(f.unit).slice(0, 20) : undefined,
  }));
  if (!fields.some((f) => f.value)) throw new HttpError(400, 'Сначала заполните поля протокола');
  const conclusion = await concludeProtocol(
    String(b.title ?? '').slice(0, 300),
    fields,
    { label: String(b.target?.label ?? '').slice(0, 200), type: String(b.target?.type ?? 'textarea'), options: (b.target?.options ?? []).map(String).slice(0, 50) },
    (req.headers.get('accept-language') ?? 'ru').slice(0, 2),
  );
  return { conclusion };
});
