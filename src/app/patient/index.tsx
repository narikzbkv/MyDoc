import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApi, useClinics } from '@/lib/auth';
import { api } from '@/lib/api';
import { fmtDate, relative } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { prepFor } from '@/lib/prep';
import type { Appointment, Protocol } from '@/lib/types';
import { CategoryShelf, type Catalog } from '@/ui/catalog';
import { Button, Card, ErrorState, Icon, IconBubble, LinkText, Loading, Row, Screen, SearchBar, Section, T, type IconName } from '@/ui/components';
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
  const follow = useApi<{ id: number; branchId: number; doctorId: number; doctorName: string; serviceId: number | null; serviceName: string | null; dueDate: string; note: string }[]>(
    '/patient/followups',
    { refetchOnFocus: true },
  );
  const myFollow = (follow.data ?? []).filter((f) => f.branchId === clinic?.id);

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
          hint={prep ? `${relative(next[0].start)}. ${tr(prep)}` : relative(next[0].start)}
        />
      ) : null}
      {next.length > 1 ? (
        <Row style={{ justifyContent: 'flex-end', marginTop: -4 }}>
          <LinkText title={`Ещё записей: ${next.length - 1}`} onPress={() => router.push('/patient/appointments')} />
        </Row>
      ) : null}

      <Pressable onPress={() => router.push('/assistant')} style={({ pressed }) => [{ borderRadius: radius.xl, overflow: 'hidden' }, pressed && { opacity: 0.9 }]}>
        <LinearGradient colors={['#1D4BD6', '#6A5CF0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <IconBubble name="ai" size={52} bg="rgba(255,255,255,0.2)" color="#fff" />
          <View style={{ flex: 1 }}>
            <T variant="h3" color="#fff">AI-ассистент</T>
            <T variant="small" color="rgba(255,255,255,0.85)">Разберёт анализы, подберёт обследования и врача</T>
          </View>
          <Icon name="chevron-right" size={20} color="#fff" />
        </LinearGradient>
      </Pressable>

      {myFollow.map((f) => (
        <Card key={f.id} tone={colors.warningSoft} style={{ gap: 8 }}>
          <Row gap={10}>
            <IconBubble name="calendar-clock" size={42} bg="#fff" color={colors.warning} />
            <View style={{ flex: 1 }}>
              <T variant="h3">Контрольный визит до {fmtDate(f.dueDate)}</T>
              <T variant="small">{f.doctorName}{f.note ? ` · ${f.note}` : ''}</T>
            </View>
          </Row>
          <Row gap={8}>
            <Button
              title="Записаться"
              icon="calendar-plus"
              small
              style={{ flex: 1 }}
              onPress={() =>
                bookHere(f.serviceId ? { serviceId: String(f.serviceId), serviceName: f.serviceName ?? '', staffId: String(f.doctorId), staffName: f.doctorName } : { staffId: String(f.doctorId), staffName: f.doctorName })
              }
            />
            <Button
              title="Уже записан(а)"
              variant="light"
              small
              style={{ flex: 1 }}
              onPress={async () => {
                await api('/patient/followups', { method: 'POST', body: { id: f.id } }).catch(() => undefined);
                follow.reload();
              }}
            />
          </Row>
        </Card>
      ))}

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
            <CategoryShelf key={c.id} title={c.name} services={c.services.slice(0, 8)} phoneOnly={c.phoneOnly} branchId={clinic.id} index={i + 1} onAll={c.services.length ? () => bookHere({ q: c.name }) : undefined} />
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
