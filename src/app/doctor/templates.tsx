import { useApi } from '@/lib/auth';
import type { ProtocolTemplate } from '@/lib/types';
import { Badge, Card, ErrorState, IconBubble, Loading, Notice, Row, Screen, T } from '@/ui/components';
import { AppHeader } from '@/ui/header';
import { categoryIcon } from '@/ui/icons';

export default function Templates() {
  const q = useApi<ProtocolTemplate[]>('/doctor/templates');
  return (
    <Screen edges={['top']} tabs header={<AppHeader role="doctor" title="ШАБЛОНЫ ПРОТОКОЛОВ" />} refreshing={q.refreshing} onRefresh={q.refresh}>
      <Notice text="Шаблоны протоколов из MyDoc: структура разделов, типы полей и варианты ответов сохраняются. Новый протокол создаётся из карточки пациента." />
      {q.loading && !q.data ? <Loading text="Загружаем шаблоны…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data?.map((t) => (
        <Card key={t.id}>
          <Row gap={12}>
            <IconBubble name={categoryIcon(t.title) === 'hospital' ? 'notebook' : categoryIcon(t.title)} size={42} />
            <T variant="h3" style={{ flex: 1 }}>{t.title}</T>
          </Row>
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
