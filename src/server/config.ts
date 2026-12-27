// Серверная конфигурация. Читается только в API-роутах (+api.ts), в клиентский бандл не попадает.

/** Разбирает список «телефон:пароль,…» в Map с ключом-номером из одних цифр. */
function parseLogins(raw: string | undefined): Map<string, string> {
  return new Map(
    (raw || '')
      .split(',')
      .map((x) => x.trim().split(':'))
      .filter((x) => x.length === 2 && x[0] && x[1])
      .map(([ph, pw]) => [ph.replace(/\D/g, ''), pw] as [string, string]),
  );
}

export const config = {
  apiBase: process.env.MYDOC_API_BASE || 'https://api.my-doc.kz/api',
  apiToken: process.env.MYDOC_API_TOKEN || '',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret',
  sessionTtlSec: 60 * 60 * 12,
  patientAuthMode: (process.env.PATIENT_AUTH_MODE === 'demo' ? 'demo' : 'cab') as 'cab' | 'demo',
  cabUrl: process.env.MYDOC_CAB_URL || 'https://temp.my-doc.kz/dm-cab-auth.html',
  otpDemo: process.env.OTP_DEMO !== '0',
  /** Общий демо-пароль врача для номеров, которых нет в DOCTOR_LOGINS. */
  doctorDemoPassword: process.env.DOCTOR_DEMO_PASSWORD || '',
  /**
   * Пароли врачей по номеру, выданные заказчиком. В API MyDoc нет проверки пароля сотрудника,
   * поэтому пароли тестовых врачей задаются на сервере. Формат: «телефон:пароль,…».
   */
  doctorLogins: parseLogins(process.env.DOCTOR_LOGINS),
  /**
   * Демо-пароли пациентов для тестовых номеров, чей пароль MyDoc отправляет только в WhatsApp
   * (например, карточка, заведённая для проверки сценария «врач + пациент»). Формат: «телефон:пароль,…».
   */
  demoPatientLogins: parseLogins(process.env.DEMO_PATIENT_LOGINS),
  patientSourceId: Number(process.env.PATIENT_SOURCE_ID) || 0,
  /** Ограничение MyDoc API: не более одного запроса в 2 секунды. */
  minIntervalMs: Number(process.env.MYDOC_MIN_INTERVAL_MS) || 2050,
  /** Регистрация новых пациентов из приложения (POST /patients). */
  allowRegistration: process.env.ALLOW_REGISTRATION !== '0',
  dataDir: process.env.DATA_DIR || 'data',
  /** Ключи внешних МИС для API голосового ввода (/api/v1/voice). Формат: «клиент:ключ,…». Пусто — API выключен. */
  voiceApiKeys: new Map(
    (process.env.VOICE_API_KEYS || '')
      .split(',')
      .map((x) => x.trim().split(':'))
      .filter((x) => x.length === 2 && x[0] && x[1].length >= 24) as [string, string][],
  ),
  /** Домены страниц МИС, которым разрешено обращаться к API голосового ввода из браузера. */
  voiceApiOrigins: (process.env.VOICE_API_ORIGINS || 'https://app.my-doc.kz').split(',').map((x) => x.trim()).filter(Boolean),
  /** Часовой пояс MyDoc: Asia/Almaty (UTC+5), без смещения в строках. */
  tzOffsetSec: 5 * 3600,
};
