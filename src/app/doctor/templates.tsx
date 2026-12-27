import { useState } from 'react';

import { useApi } from '@/lib/auth';
import { matches } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { TemplateItem } from '@/lib/types';
import { Badge, Card, ErrorState, IconBubble, Input, Loading, Notice, Row, Screen, T } from '@/ui/components';
import { AppHeader } from '@/ui/header';
import { categoryIcon } from '@/ui/icons';

export default function Templates() {
  const q = useApi<TemplateItem[]>('/doctor/templates?list=1');
  const [search, setSearch] = useState('');
  const found = (q.data ?? []).filter((t) => matches(`${t.title} ${t.mark ?? ''}`, search));
  return (
    <Screen edges={['top']} tabs header={<AppHeader role="doctor" title="ШАБЛОНЫ ПРОТОКОЛОВ" />} refreshing={q.refreshing} onRefresh={q.refresh}>
      <Notice text="Шаблоны протоколов из MyDoc: структура разделов, типы полей и варианты ответов сохраняются. Новый протокол создаётся из карточки пациента." />
      {q.loading && !q.data ? <Loading text="Загружаем шаблоны…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data ? <Input icon="search" value={search} onChangeText={setSearch} placeholder="Поиск: почки, скрининг, щитовидная" autoCorrect={false} /> : null}
      {found.map((t) => (
        <Card key={t.id}>
          <Row gap={12}>
            <IconBubble name={categoryIcon(t.title) === 'hospital' ? 'notebook' : categoryIcon(t.title)} size={42} />
            <T variant="h3" style={{ flex: 1 }}>{t.title}</T>
          </Row>
          <Row>
            <Badge label={tr('{0} полей', t.fields)} tone="info" />
            {t.mark ? <Badge label={t.mark} tone="success" /> : null}
          </Row>
        </Card>
      ))}
      {q.data && !found.length ? <T variant="small">Шаблон не найден. Измените запрос.</T> : null}
    </Screen>
  );
}
