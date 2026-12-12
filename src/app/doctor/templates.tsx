import { useApi } from '@/lib/auth';
import type { ProtocolTemplate } from '@/lib/types';
import { Badge, Card, ErrorState, Loading, Notice, Row, Screen, T } from '@/ui/components';

export default function Templates() {
  const q = useApi<ProtocolTemplate[]>('/doctor/templates');
  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <Notice text="Шаблоны протоколов из MyDoc: структура разделов, типы полей и варианты ответов сохраняются. Новый протокол создаётся из карточки пациента." />
      {q.loading && !q.data ? <Loading text="Загружаем шаблоны…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data?.map((t) => (
        <Card key={t.id}>
          <T variant="h3">{t.title}</T>
          <Row>
            <Badge label={`${t.groups.length} разд.`} tone="neutral" />
            <Badge label={`${t.groups.reduce((n, g) => n + g.fields.length, 0)} полей`} tone="info" />
          </Row>
          <T variant="small" numberOfLines={2}>{t.groups.slice(1).map((g) => g.name).join(' · ')}</T>
        </Card>
      ))}
    </Screen>
  );
}
