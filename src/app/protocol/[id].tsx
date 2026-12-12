import { Stack, useLocalSearchParams } from 'expo-router';
import { Share } from 'react-native';

import { useApi, useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import type { Protocol } from '@/lib/types';
import { Badge, Button, Card, ErrorState, InfoLine, Loading, Notice, Row, Screen, T } from '@/ui/components';
import { ProtocolView } from '@/ui/domain';
import { colors } from '@/ui/theme';

function asText(p: Protocol) {
  const lines = [p.title, `${fmtDate(p.date)} · ${p.doctorName} · ${p.branchName}`, ''];
  for (const g of p.groups) {
    const filled = g.fields.filter((f) => f.value?.trim());
    if (!filled.length) continue;
    lines.push(g.name.toUpperCase());
    for (const f of filled) lines.push(`${f.label ? `${f.label}: ` : ''}${f.value}${f.type === 'numbers' && f.unit ? ` ${f.unit}` : ''}`);
    lines.push('');
  }
  return lines.join('\n');
}

export default function ProtocolScreen() {
  const { id, patientId } = useLocalSearchParams<{ id: string; patientId?: string }>();
  const { role } = useAuth();
  const as = role === 'doctor' ? 'doctor' : 'patient';
  const q = useApi<Protocol>(`/protocols/${id}?as=${as}${patientId ? `&patient_id=${patientId}` : ''}`);
  const p = q.data;

  return (
    <>
      <Stack.Screen options={{ title: p?.title ? 'Протокол' : 'Загрузка…' }} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        {q.loading && !p ? <Loading /> : null}
        {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
        {p ? (
          <>
            <Card style={{ gap: 8 }}>
              <T variant="h2">{p.title}</T>
              <InfoLine icon="calendar-outline" text={fmtDate(p.date)} color={colors.text} />
              <InfoLine icon="person-outline" text={p.doctorName} color={colors.text} />
              <InfoLine icon="business-outline" text={p.branchName} color={colors.text} />
              <Row>
                {p.source === 'mydoc' ? <Badge label="MyDoc" tone="success" /> : <Badge label="Ожидает метода API MyDoc" tone="warning" />}
              </Row>
            </Card>
            {p.source === 'app' ? (
              <Notice tone="warning" text="Протокол заполнен в приложении и сохранён в формате MyDoc. В МИС он попадёт, когда MyDoc откроет метод записи осмотра." />
            ) : null}
            <ProtocolView p={p} />
            <Button title="Поделиться / сохранить" icon="share-outline" variant="secondary" onPress={() => Share.share({ message: asText(p), title: p.title })} />
          </>
        ) : null}
      </Screen>
    </>
  );
}
