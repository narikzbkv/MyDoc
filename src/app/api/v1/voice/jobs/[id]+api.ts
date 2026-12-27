import { preflight, readJob, requireClient, voiceHandler } from '@/server/voice-api';

export const OPTIONS = preflight;

/** Состояние задания: processing (stage: transcribing | filling | concluding) или done с результатом. */
export const GET = voiceHandler(async (req, { id }) => readJob(requireClient(req), id));
