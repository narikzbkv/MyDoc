// Production-сервер для хостинга (Render и любой Node 22.13+).
// Сборка: npx expo export -p web → dist/client (веб-версия) и dist/server (API-роуты BFF).
// Секреты (MYDOC_API_TOKEN, SESSION_SECRET, OPENAI_API_KEY и т. д.) задаются переменными окружения хостинга.
const path = require('node:path');
const express = require('express');
const { createRequestHandler } = require('expo-server/adapter/express');

process.env.NODE_ENV = 'production';

const CLIENT_BUILD_DIR = path.join(process.cwd(), 'dist/client');
const SERVER_BUILD_DIR = path.join(process.cwd(), 'dist/server');

// Обрыв чужого соединения (OpenAI, MyDoc, телефон) не должен останавливать сервер для всех остальных.
const NETWORK_ERRORS = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ECONNABORTED']);
process.on('uncaughtException', (e) => {
  if (NETWORK_ERRORS.has(e?.code)) {
    console.error('[net]', e.code, e.message);
    return;
  }
  console.error(e);
  process.exit(1);
});

const app = express();
app.disable('x-powered-by');

// Проверка живости для хостинга и пинга, чтобы бесплатный сервер не засыпал.
app.get('/healthz', (_req, res) => res.type('text').send('ok'));

// Скрипт голосового ввода подключён на страницах МИС: браузер каждый раз сверяет версию, чтобы исправления доходили сразу.
app.use('/voice', express.static(path.join(CLIENT_BUILD_DIR, 'voice'), { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
app.use(express.static(CLIENT_BUILD_DIR, { maxAge: '1h', extensions: ['html'] }));
// API голосового ввода вызывают страницы МИС с другого домена. Проверка источника защищает от подделки запросов через cookie,
// а здесь доступ только по токену в заголовке; допустимые домены задаёт VOICE_API_ORIGINS. Для остальных маршрутов проверка остаётся.
app.all('/api/v1/voice/{*rest}', createRequestHandler({ build: SERVER_BUILD_DIR }, { checkOrigin: false }));
app.all('/{*all}', createRequestHandler({ build: SERVER_BUILD_DIR }));

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`MyDoc server listening on http://localhost:${port}`);
});
