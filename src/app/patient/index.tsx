import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApi, useClinics } from '@/lib/auth';
import { relative } from '@/lib/format';
import { prepFor } from '@/lib/prep';
import type { Appointment, Protocol } from '@/lib/types';
import { CategoryShelf, type Catalog } from '@/ui/catalog';
import { Card, ErrorState, Icon, IconBubble, LinkText, Loading, Row, Screen, SearchBar, Section, T, type IconName } from '@/ui/components';
import { NextVisitCard, ProtocolCard } from '@/ui/domain';
import { AppHeader } from '@/ui/header';
import { colors, radius } from '@/ui/theme';

/** Плитка «Запись на приём» в стиле витрины. */
function BookTile({ title, text, icon, onPress, big, grad }: { title: string; text?: string; icon: IconName; onPress: () => void; big?: boolean; grad?: readonly [string, string] }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.tile, { flex: big ? 1.15 : 1 }, pressed && { opacity: 0.88 }]}>
      {grad ? <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      <T variant="h3" color={grad ? '#fff' : colors.ink}>{title}</T>
      {text ? <T variant="small" color={grad ? 'rgba(255,255,255,0.85)' : colors.muted}>{text}</T> : null}
      <View style={{ flex: 1 }} />
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={[st.arrow, grad ? { backgroundColor: 'rgba(255,255,255,0.22)' } : null]}>
          <Icon name="arrow-right" size={18} color={grad ? '#fff' : colors.primary} />
        </View>
        <Icon name={icon} size={big ? 64 : 36} color={grad ? 'rgba(255,255,255,0.9)' : colors.sky} stroke={1.3} />
      </Row>
    </Pressable>
  );
}

function CardTile({ icon, title, onPress }: { icon: IconName; title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.mini, pressed && { opacity: 0.85 }]}>
      <IconBubble name={icon} size={40} bg={colors.skySoft} color="#0B7DB8" />
      <T variant="label" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{title}</T>
    </Pressable>
  );
}

export default function PatientHome() {
  const clinics = useClinics('patient');
  const clinic = clinics.selected;
  const appts = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments', { refetchOnFocus: true });
  const protocols = useApi<Protocol[]>('/patient/protocols');
  const catalog = useApi<Catalog>(clinic ? `/catalog?branch_id=${clinic.id}` : null);

  const next = appts.data?.upcoming.filter((a) => a.branchId === clinic?.id) ?? [];
  const lastProtocol = protocols.data?.find((p) => p.branchId === clinic?.id);
  const bookHere = (params: Record<string, string> = {}) => {
    if (clinic) router.push({ pathname: '/book', params: { branchId: String(clinic.id), ...params } });
  };
  const prep = next[0] ? prepFor(next[0].services.map((s) => s.name))[0]?.items[0] : undefined;

  return (
    <Screen
      edges={['top']}
      tabs
      header={<AppHeader role="patient" />}
      refreshing={appts.refreshing}
      onRefresh={() => {
        appts.refresh();
        protocols.refresh();
        catalog.refresh();
        clinics.refresh();
      }}
    >
      <SearchBar placeholder="Поиск врачей, услуг, записей" onPress={() => router.push('/search')} />

      {clinics.error ? <ErrorState message={clinics.error} onRetry={clinics.reload} /> : null}

      <Section title="Запись на приём">
        <View style={{ flexDirection: 'row', gap: 10, height: 210 }}>
          <BookTile big title="В клинику" text="Очный приём у врача" icon="hospital" grad={['#2457E6', '#3FA7F0']} onPress={() => bookHere()} />
          <View style={{ flex: 1, gap: 10 }}>
            <BookTile title="На УЗИ" icon="scan" onPress={() => bookHere({ q: 'УЗИ' })} />
            <BookTile title="Анализы" icon="test-tubes" onPress={() => bookHere({ q: 'Анализы' })} />
          </View>
        </View>
      </Section>

      {appts.loading && !appts.data ? <Loading text="Загружаем ваши записи…" /> : null}
      {appts.error ? <ErrorState message={appts.error} onRetry={appts.reload} /> : null}
      {next[0] ? (
        <NextVisitCard
          a={next[0]}
          onPress={() => router.push(`/appointment/${next[0].id}`)}
          hint={prep ? `${relative(next[0].start)}. ${prep}` : relative(next[0].start)}
        />
      ) : null}
      {next.length > 1 ? (
        <Row style={{ justifyContent: 'flex-end', marginTop: -4 }}>
          <LinkText title={`Ещё записей: ${next.length - 1}`} onPress={() => router.push('/patient/appointments')} />
        </Row>
      ) : null}

      <View style={st.medcard}>
        <T variant="h2">Моя медкарта</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <CardTile icon="stethoscope" title="Приёмы" onPress={() => router.push({ pathname: '/patient/records', params: { tab: 'visits' } })} />
          <CardTile icon="file" title="Заключения" onPress={() => router.push({ pathname: '/patient/records', params: { tab: 'protocols' } })} />
          <CardTile icon="test-tubes" title="Анализы" onPress={() => router.push({ pathname: '/patient/records', params: { tab: 'analyses' } })} />
          <CardTile icon="receipt" title="Оплаты" onPress={() => router.push('/patient/finance')} />
        </View>
      </View>

      {catalog.loading && !catalog.data ? <Loading text="Подбираем услуги клиники…" /> : null}
      {catalog.error ? <ErrorState message={catalog.error} onRetry={catalog.reload} /> : null}
      {clinic && catalog.data?.recommended.length ? (
        <CategoryShelf title="Рекомендуем вам" subtitle="По вашим визитам и свободному времени" services={catalog.data.recommended} branchId={clinic.id} index={0} />
      ) : null}

      <Card onPress={() => router.push('/chats')} tone={colors.primarySoft} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <IconBubble name="headset" size={52} bg={colors.primary} color="#fff" />
        <View style={{ flex: 1 }}>
          <T variant="h3">Вопрос врачу или в поддержку?</T>
          <T variant="small">Чаты с вашими врачами появляются после записи на приём</T>
        </View>
        <Icon name="chevron-right" size={20} color={colors.primary} />
      </Card>

      {clinic
        ? catalog.data?.categories.map((c, i) => (
            <CategoryShelf key={c.id} title={c.name} services={c.services.slice(0, 8)} branchId={clinic.id} index={i + 1} onAll={() => bookHere({ q: c.name })} />
          ))
        : null}

      {lastProtocol ? (
        <Section title="Последнее заключение">
          <ProtocolCard p={lastProtocol} onPress={() => router.push(`/protocol/${lastProtocol.id}`)} />
        </Section>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  tile: { borderRadius: radius.lg, padding: 14, gap: 4, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 1, borderColor: 'rgba(203,218,241,0.6)' },
  arrow: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  medcard: { backgroundColor: colors.bgDeep, borderRadius: radius.xl, padding: 16, gap: 12, marginTop: 4 },
  mini: { width: '48.6%', flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.md, backgroundColor: colors.card, padding: 10 },
});
