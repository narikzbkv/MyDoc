// Привязка к проекту EAS нужна только для облачной сборки (EAS Build).
// В обычном режиме (npm run tunnel) projectId не подключается: иначе dev-сервер подписывает
// манифест аккаунтом разработчика, и Expo Go у других пользователей может не открыть проект.
// EAS_BUILD выставляется на серверах сборки EAS; MYDOC_EAS=1 — для локального запуска eas-cli.
module.exports = ({ config }) => {
  if (!process.env.EAS_BUILD && !process.env.MYDOC_EAS) return config;
  return {
    ...config,
    owner: 'nkazbekovv',
    extra: { ...config.extra, eas: { projectId: 'b22389e1-9e40-49c8-a6a8-256bd173d9dc' } },
  };
};
