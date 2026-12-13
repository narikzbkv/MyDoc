import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApi, useClinics } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import type { Appointment, Protocol } from '@/lib/types';
import { Card, Empty, ErrorState, Icon, IconBubble, Loading, Notice, Row, Screen, T, type IconName } from '@/ui/components';
import { AppointmentCard, ProtocolCard } from '@/ui/domain';
import { AppHeader } from '@/ui/header';
import { colors, radius } from '@/ui/theme';

type Tab = 'visits' | 'protocols' | 'analyses' | 'docs';
const TABS: { key: Tab; title: string; icon: IconName }[] = [
  { key: 'visits', title: 'Приёмы', icon: 'stethoscope' },
  { key: 'protocols', title: 'Заключения', icon: 'file' },
  { key: 'analyses', title: 'Анализы', icon: 'test-tubes' },
  { key: 'docs', title: 'Документы', icon: 'files' },
];
const LAB = /анализ|лаборат|оак|оам|мазок|кров|моч|гормон|\bлг\b|фсг|пцр|биохим/i;

export default function Records() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'protocols');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- переход с главной в нужный раздел
    if (params.tab) setTab(params.tab);
  }, [params.tab]);

  const clinics = useClinics('patient');
  const clinic = clinics.selected;
  const protocols = useApi<Protocol[]>('/patient/protocols', { refetchOnFocus: true });
  const appts = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments', { refetchOnFocus: true });

  const prots = (protocols.data ?? []).filter((p) => p.branchId === clinic?.id);
  const visits = (appts.data?.past ?? []).filter((a) => a.branchId === clinic?.id && !a.cancelled);
  const labVisits = [...(appts.data?.upcoming ?? []), ...(appts.data?.past ?? [])].filter(
    (a) => a.branchId === clinic?.id && !a.cancelled && a.services.some((s) => LAB.test(s.name)),
  );
  const labProts = prots.filter((p) => LAB.test(p.title));
  const loading = (tab === 'visits' || tab === 'analyses' ? appts : protocols).loading;
  const error = (tab === 'visits' || tab === 'analyses' ? appts : protocols).error;

  return (
    <Screen
      edges={['top']}
      tabs
      header={<AppHeader role="patient" title="МЕДКАРТА" />}
      refreshing={protocols.refreshing}
      onRefresh={() => {
        protocols.refresh();
        appts.refresh();
      }}
    >
      <View style={st.box}>
        <T variant="h2">Моя медкарта</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TABS.map((t) => {
            const on = t.key === tab;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} style={[st.tile, on && { backgroundColor: colors.primary }]}>
                <IconBubble name={t.icon} size={38} bg={on ? 'rgba(255,255,255,0.22)' : colors.skySoft} color={on ? '#fff' : '#0B7DB8'} />
                <T variant="label" color={on ? '#fff' : colors.text} numberOfLines={1} style={{ flex: 1 }}>{t.title}</T>
              </Pressable>
            );
          })}
        </View>
      </View>

      {loading ? <Loading text="Загружаем медкарту…" /> : null}
      {error ? <ErrorState message={error} onRetry={() => { protocols.reload(); appts.reload(); }} /> : null}

      {tab === 'visits' && appts.data ? (
        visits.length ? visits.map((a) => <AppointmentCard key={a.id} a={a} onPress={() => router.push(`/appointment/${a.id}`)} />) : <Empty icon="stethoscope" title="Пока нет прошедших приёмов" text={clinic?.name} />
      ) : null}

      {tab === 'protocols' && protocols.data ? (
        prots.length ? prots.map((p) => <ProtocolCard key={p.id} p={p} onPress={() => router.push(`/protocol/${p.id}`)} />) : <Empty icon="file" title="Заключений пока нет" text={clinic?.name} />
      ) : null}

      {tab === 'analyses' && appts.data ? (
        <>
          <Notice icon="flask" text="Здесь — сдачи анализов и заключения по ним. Бланки лаборатории появятся, когда MyDoc откроет API результатов." />
          {labProts.map((p) => <ProtocolCard key={p.id} p={p} onPress={() => router.push(`/protocol/${p.id}`)} />)}
          {labVisits.map((a) => <AppointmentCard key={a.id} a={a} onPress={() => router.push(`/appointment/${a.id}`)} />)}
          {!labProts.length && !labVisits.length ? <Empty icon="test-tubes" title="Анализов пока нет" /> : null}
        </>
      ) : null}

      {tab === 'docs' && protocols.data ? (
        <>
          <Notice icon="download" text="Любое заключение можно скачать в PDF или отправить — откройте документ и нажмите «Скачать PDF»." />
          {prots.length ? (
            prots.map((p) => (
              <Card key={p.id} onPress={() => router.push(`/protocol/${p.id}`)}>
                <Row gap={12}>
                  <View style={st.pdf}>
                    <T variant="caption" color={colors.danger}>PDF</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T variant="h3" numberOfLines={1}>{p.title}</T>
                    <T variant="small">{fmtDate(p.date)} · {p.doctorName}</T>
                  </View>
                  <Icon name="download" size={20} color={colors.primary} />
                </Row>
              </Card>
            ))
          ) : (
            <Empty icon="files" title="Документов пока нет" />
          )}
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  box: { backgroundColor: colors.bgDeep, borderRadius: radius.xl, padding: 16, gap: 12 },
  tile: { width: '48.6%', flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.md, backgroundColor: colors.card, padding: 10 },
  pdf: { width: 44, height: 52, borderRadius: 10, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' },
});
