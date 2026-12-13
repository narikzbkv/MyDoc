import { aiEnabled, aiHistory, askAssistant, clearAiHistory } from '@/server/ai';
import { branchMap } from '@/server/directory';
import { handler, HttpError, intParam, query, readJson } from '@/server/http';
import { requireSession } from '@/server/session';

const langOf = (req: Request) => (req.headers.get('accept-language') ?? 'ru').slice(0, 2);

async function branchName(id: number) {
  const b = (await branchMap()).get(id);
  if (!b) throw new HttpError(404, 'Клиника не найдена');
  return b.short_name || b.name;
}

/** AI-ассистент пациента: история диалога по выбранному филиалу. */
export const GET = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const branchId = intParam(query(req).get('branch_id'), 'branch_id');
  return { enabled: aiEnabled(), messages: aiHistory(s, branchId) };
});

export const POST = handler(async (req) => {
  const s = requireSession(req, 'patient');
  const b = await readJson<{ branch_id?: number; text?: string; image?: string; protocolId?: string }>(req);
  const branchId = intParam(String(b.branch_id ?? ''), 'branch_id');
  const messages = await askAssistant(s, branchId, await branchName(branchId), langOf(req), String(b.text ?? ''), b.image || undefined, b.protocolId || undefined);
  return { messages };
});

export const DELETE = handler(async (req) => {
  const s = requireSession(req, 'patient');
  clearAiHistory(s, intParam(query(req).get('branch_id'), 'branch_id'));
  return { cleared: true };
});
