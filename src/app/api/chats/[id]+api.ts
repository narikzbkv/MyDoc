import { assertChatAccess, chatById, markChatRead, messagesOf, postMessage } from '@/server/chats';
import { handler, intParam, query, readJson } from '@/server/http';
import { requireSession } from '@/server/session';

const roleOf = (req: Request) => (query(req).get('role') === 'doctor' ? 'doctor' : 'patient');

/** Сообщения чата (с id > after — для опроса новых). */
export const GET = handler(async (req, params) => {
  const as = roleOf(req);
  const s = requireSession(req, as);
  const chat = assertChatAccess(chatById(intParam(params.id, 'id')), s, as);
  markChatRead(chat.id, as);
  return {
    chat: {
      id: chat.id,
      kind: chat.kind,
      title: chat.kind === 'support' ? 'Служба поддержки' : as === 'patient' ? chat.doctor_name : chat.patient_name,
      patientId: chat.patient_id,
      branchId: chat.branch_id,
    },
    messages: messagesOf(chat.id, Number(query(req).get('after')) || 0),
  };
});

export const POST = handler(async (req, params) => {
  const as = roleOf(req);
  const s = requireSession(req, as);
  const chat = assertChatAccess(chatById(intParam(params.id, 'id')), s, as);
  const b = await readJson<{ text?: string }>(req);
  const id = postMessage(chat, s, as, String(b.text ?? ''));
  return { id };
});
