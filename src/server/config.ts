// Серверная конфигурация. Читается только в API-роутах (+api.ts), в клиентский бандл не попадает.
export const config = {
  apiBase: process.env.MYDOC_API_BASE || 'https://api.my-doc.kz/api',
  apiToken: process.env.MYDOC_API_TOKEN || '',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret',
  sessionTtlSec: 60 * 60 * 12,
  patientAuthMode: (process.env.PATIENT_AUTH_MODE === 'demo' ? 'demo' : 'cab') as 'cab' | 'demo',
  cabUrl: process.env.MYDOC_CAB_URL || 'https://temp.my-doc.kz/dm-cab-auth.html',
  otpDemo: process.env.OTP_DEMO !== '0',
  doctorDemoPassword: process.env.DOCTOR_DEMO_PASSWORD || '',
  /**
   * Демо-пароли пациентов для тестовых номеров, чей пароль MyDoc отправляет только в WhatsApp
   * (например, карточка, заведённая для проверки сценария «врач + пациент»). Формат: «телефон:пароль,…».
   */
  demoPatientLogins: new Map(
    (process.env.DEMO_PATIENT_LOGINS || '')
      .split(',')
      .map((x) => x.trim().split(':'))
      .filter((x) => x.length === 2 && x[0] && x[1])
      .map(([ph, pw]) => [ph.replace(/\D/g, ''), pw] as [string, string]),
  ),
  patientSourceId: Number(process.env.PATIENT_SOURCE_ID) || 0,
  /** Ограничение MyDoc API: не более одного запроса в 2 секунды. */
  minIntervalMs: Number(process.env.MYDOC_MIN_INTERVAL_MS) || 2050,
  /** Регистрация новых пациентов из приложения (POST /patients). */
  allowRegistration: process.env.ALLOW_REGISTRATION !== '0',
  dataDir: process.env.DATA_DIR || 'data',
  /** Часовой пояс MyDoc: Asia/Almaty (UTC+5), без смещения в строках. */
  tzOffsetSec: 5 * 3600,
};
