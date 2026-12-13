import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useApi, useAuth, useClinics } from '@/lib/auth';
import { fmtDateShort, money } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Card, ErrorState, IconBubble, Loading, Notice, Row, Screen, Section, Segmented, T, type IconName } from '@/ui/components';
import { AppHeader } from '@/ui/header';
import { colors, fonts, radius } from '@/ui/theme';

interface M { total: number; done: number; noShow: number; cancelled: number; online: number; hours: number; revenue: number }
interface Stats {
  scope: 'clinic' | 'doctor';
  days: number;
  total: M;
  byDoctor: (M & { id: number; name: string })[];
  byDay: { date: string; count: number }[];
  app: { confirmed: number; questionnaires: number; reviews: number; rating: number | null };
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Kpi({ icon, label, value, hint }: { icon: IconName; label: string; value: string; hint?: string }) {
  return (
    <Card style={{ width: '48.5%', gap: 6, padding: 14 }}>
      <IconBubble name={icon} size={34} bg={colors.skySoft} color="#0B7DB8" />
      <Text style={st.kpi}>{value}</Text>
      <T variant="small">{label}</T>
      {hint ? <T variant="caption" color={colors.primary}>{tr(hint).toUpperCase()}</T> : null}
    </Card>
  );
}

/** Аналитика: врач — свои показатели, руководитель — вся клиника и сравнение врачей. Данные — журнал MyDoc. */
export default function DoctorStats() {
  const { user } = useAuth();
  const clinics = useClinics('doctor');
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const q = useApi<Stats>(clinics.selected ? `/doctor/stats?branch_id=${clinics.selected.id}&days=${days}` : null, { refetchOnFocus: true });
  const d = q.data;
  const max = Math.max(1, ...(d?.byDay.map((x) => x.count) ?? [1]));
  const active = d ? d.total.total - d.total.cancelled : 0;

  return (
    <Screen edges={['top']} tabs header={<AppHeader role="doctor" title={user?.manager ? 'АНАЛИТИКА КЛИНИКИ' : 'МОЯ СТАТИСТИКА'} />} refreshing={q.refreshing} onRefresh={q.refresh}>
      <Segmented
        value={days}
        onChange={setDays}
        options={[
          { key: '7', label: '7 дней' },
          { key: '30', label: '30 дней' },
          { key: '90', label: '90 дней' },
        ]}
      />
      {q.loading && !d ? <Loading text="Считаем показатели…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {d ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Kpi icon="calendar-check" label="Приёмов" value={String(active)} hint={`${d.total.hours} ч`} />
            <Kpi icon="circle-check" label="Пациент пришёл" value={String(d.total.done)} hint={`${pct(d.total.done, active)}%`} />
            <Kpi icon="calendar-x" label="Отмены и неявки" value={String(d.total.cancelled + d.total.noShow)} hint={`${pct(d.total.cancelled + d.total.noShow, d.total.total)}%`} />
            <Kpi icon="sparkles" label="Онлайн-записи" value={String(d.total.online)} hint={`${pct(d.total.online, d.total.total)}%`} />
          </View>
          <Card style={{ gap: 4 }}>
            <T variant="small">Выручка по оказанным услугам</T>
            <Text style={st.kpi}>{money(d.total.revenue)}</Text>
          </Card>

          <Section title="Загрузка по дням">
            <Card>
              <View style={st.chart}>
                {d.byDay.map((x) => (
                  <View key={x.date} style={st.barWrap}>
                    <View style={[st.bar, { height: `${Math.max(4, (x.count / max) * 100)}%`, backgroundColor: x.count ? colors.primary : colors.line }]} />
                  </View>
                ))}
              </View>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="small">{fmtDateShort(d.byDay[0]?.date ?? '')}</T>
                <T variant="small">{tr('Максимум: {0} в день', max)}</T>
                <T variant="small">{fmtDateShort(d.byDay[d.byDay.length - 1]?.date ?? '')}</T>
              </Row>
            </Card>
          </Section>

          {d.scope === 'clinic' ? (
            <Section title="Врачи клиники">
              {d.byDoctor.map((x) => (
                <Card key={x.id} style={{ gap: 6, padding: 14 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T variant="h3" style={{ flex: 1 }} numberOfLines={1}>{x.name}</T>
                    <T variant="h3" color={colors.primary}>{money(x.revenue)}</T>
                  </Row>
                  <View style={st.track}>
                    <View style={[st.fill, { width: `${pct(x.total, d.byDoctor[0]?.total ?? 1)}%` }]} />
                  </View>
                  <T variant="small">
                    {tr('Приёмов: {0} · пришли: {1} · отмены: {2} · онлайн: {3} · {4} ч', x.total - x.cancelled, x.done, x.cancelled + x.noShow, x.online, x.hours)}
                  </T>
                </Card>
              ))}
            </Section>
          ) : null}

          <Section title="Вклад приложения">
            <Card style={{ gap: 6 }}>
              <T>{tr('Подтверждённых визитов: {0}', d.app.confirmed)}</T>
              <T>{tr('Анкет перед приёмом: {0}', d.app.questionnaires)}</T>
              <T>{tr('Отзывов: {0}{1}', d.app.reviews, d.app.rating ? ` · ★ ${d.app.rating}` : '')}</T>
            </Card>
          </Section>
          <Notice text={d.scope === 'clinic' ? 'Показатели всех врачей филиала по журналу MyDoc. Доступно администратору и руководителю.' : 'Ваши показатели по журналу MyDoc. Сводка по всем врачам доступна руководителю клиники.'} />
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  kpi: { fontFamily: fonts.display, fontSize: 28, color: colors.ink },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 2, marginBottom: 8 },
  barWrap: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { borderRadius: 3, minHeight: 3 },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.bgDeep, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.sky, borderRadius: radius.pill },
});
