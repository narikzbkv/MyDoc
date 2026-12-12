import { View } from 'react-native';

import { useApi, useClinics } from '@/lib/auth';
import { fmtDate, money } from '@/lib/format';
import type { FinanceBranch } from '@/lib/types';
import { Badge, Card, Empty, ErrorState, Ionicons, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { ClinicSwitcher } from '@/ui/domain';
import { colors } from '@/ui/theme';

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card style={{ flex: 1, gap: 4 }}>
      <T variant="small">{label}</T>
      <T variant="h3" color={tone}>{value}</T>
    </Card>
  );
}

export default function Finance() {
  const clinics = useClinics('patient');
  const q = useApi<FinanceBranch[]>('/patient/finance', { refetchOnFocus: true });
  const clinic = clinics.selected;
  const f = q.data?.find((b) => b.branchId === clinic?.id);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <ClinicSwitcher clinics={clinics.list} selectedId={clinic?.id} onSelect={clinics.select} />
      <Notice text="Платежи и бонусы учитываются отдельно по каждой клинике." />
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && !f ? <Empty icon="wallet-outline" title="Платежей нет" text={clinic ? `Клиника: ${clinic.name}` : undefined} /> : null}
      {f ? (
        <>
          <Row gap={10}>
            <Stat label="Оплачено" value={money(f.paidTotal)} />
            <Stat label="К оплате" value={money(f.due)} tone={f.due ? colors.warning : undefined} />
          </Row>
          <Row gap={10}>
            <Stat label="Оплачено бонусами" value={money(f.bonusPaid)} />
            <Stat label="Возвраты" value={money(f.refunds)} />
          </Row>
          {f.due > 0 ? (
            <Notice
              tone="warning"
              icon="card-outline"
              text="Онлайн-оплата через Kaspi / WebKassa подключится после того, как MyDoc откроет API-сценарий оплаты. Сейчас предоплату можно внести в клинике."
            />
          ) : null}
          <Section title="История оплат">
            {f.payments.map((p) => (
              <Card key={p.id} style={{ paddingVertical: 12 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={10} style={{ flex: 1 }}>
                    <Ionicons name={p.type === 'refund' ? 'arrow-undo-outline' : 'checkmark-circle-outline'} size={22} color={p.cancelled ? colors.muted : colors.success} />
                    <View style={{ flex: 1 }}>
                      <T variant="h3">{p.method}</T>
                      <T variant="small">{fmtDate(p.date)} · запись №{p.recordId}</T>
                    </View>
                  </Row>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <T variant="h3" color={p.cancelled ? colors.muted : colors.text}>{p.type === 'refund' ? '−' : ''}{money(p.amount)}</T>
                    {p.cancelled ? <Badge label="Отменён" tone="danger" /> : p.hasCheck ? <Badge label="Чек" tone="success" /> : null}
                  </View>
                </Row>
              </Card>
            ))}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
