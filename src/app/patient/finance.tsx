import { LinearGradient } from 'expo-linear-gradient';
import { Linking, Pressable, Text, View } from 'react-native';

import { useApi, useClinics } from '@/lib/auth';
import { fmtDate, money } from '@/lib/format';
import type { FinanceBranch } from '@/lib/types';
import { Badge, Card, Empty, ErrorState, Icon, IconBubble, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { AppHeader } from '@/ui/header';
import { colors, fonts, radius } from '@/ui/theme';

function Stat({ label, value, tone, icon }: { label: string; value: string; tone?: string; icon: 'gift' | 'undo' }) {
  return (
    <Card style={{ flex: 1, gap: 6 }}>
      <IconBubble name={icon} size={34} bg={colors.skySoft} color="#0B7DB8" />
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
    <Screen edges={['top']} tabs header={<AppHeader role="patient" title="ФИНАНСЫ" />} refreshing={q.refreshing} onRefresh={q.refresh}>
      {q.loading && !q.data ? <Loading text="Считаем оплаты…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && !f ? <Empty icon="wallet" title="Платежей нет" text={clinic ? `Филиал: ${clinic.name}` : undefined} /> : null}
      {f ? (
        <>
          <View style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
            <LinearGradient colors={['#163C9E', '#2F7BEA', '#4DBDF3']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 20, gap: 14 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="caption" color="rgba(255,255,255,0.75)">ОПЛАЧЕНО В КЛИНИКЕ</T>
                <Icon name="card" size={22} color="rgba(255,255,255,0.85)" />
              </Row>
              <Text style={{ fontFamily: fonts.display, fontSize: 36, color: '#fff' }}>{money(f.paidTotal)}</Text>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="small" color="rgba(255,255,255,0.85)">{clinic?.name}</T>
                <View style={{ backgroundColor: f.due ? 'rgba(255,241,217,0.95)' : 'rgba(255,255,255,0.2)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 }}>
                  <T variant="label" color={f.due ? colors.warning : '#fff'}>{f.due ? `К оплате ${money(f.due)}` : 'Долгов нет'}</T>
                </View>
              </Row>
            </LinearGradient>
          </View>
          <Row gap={10}>
            <Stat icon="gift" label="Оплачено бонусами" value={money(f.bonusPaid)} />
            <Stat icon="undo" label="Возвраты" value={money(f.refunds)} />
          </Row>
          <Notice text="Платежи и бонусы учитываются отдельно по каждой клинике и не смешиваются." />
          {f.due > 0 ? (
            <Notice tone="warning" icon="card" text="Онлайн-оплата через Kaspi / WebKassa подключится, когда MyDoc откроет API-сценарий оплаты. Сейчас оплатить можно в клинике." />
          ) : null}
          {f.checks?.length ? (
            <Section title="Фискальные чеки">
              {f.checks.map((c) => (
                <Pressable key={c.id} disabled={!c.url} onPress={() => c.url && Linking.openURL(c.url)}>
                  <Card style={{ paddingVertical: 12 }}>
                    <Row gap={12}>
                      <IconBubble name="receipt" size={40} bg={colors.skySoft} color="#0B7DB8" />
                      <View style={{ flex: 1 }}>
                        <T variant="h3">{c.refund ? 'Чек возврата' : 'Чек'} №{c.number}</T>
                        <T variant="small">{fmtDate(c.date)}{c.url ? ' · открыть в ОФД' : ''}</T>
                      </View>
                      <T variant="h3">{c.refund ? '−' : ''}{money(c.amount)}</T>
                    </Row>
                  </Card>
                </Pressable>
              ))}
            </Section>
          ) : null}
          <Section title="История оплат">
            {f.payments.map((p) => (
              <Card key={p.id} style={{ paddingVertical: 12 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={12} style={{ flex: 1 }}>
                    <IconBubble
                      name={p.type === 'refund' ? 'undo' : 'circle-check'}
                      size={40}
                      bg={p.cancelled ? colors.bgDeep : p.type === 'refund' ? colors.warningSoft : colors.successSoft}
                      color={p.cancelled ? colors.muted : p.type === 'refund' ? colors.warning : colors.success}
                    />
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
