import { branches } from '@/server/directory';
import { handler } from '@/server/http';

/** Публичный список клиник для регистрации нового пациента (только названия). */
export const GET = handler(async () => (await branches()).map((b) => ({ id: b.id, name: b.short_name || b.name, legalName: b.name })));
