import { issueVoiceToken, requireApiKey, voiceHandler } from '@/server/voice-api';

/** Токен на 15 минут для браузера врача. Вызывает сервер МИС со своим ключом X-Api-Key. */
export const POST = voiceHandler(async (req) => issueVoiceToken(requireApiKey(req)));
