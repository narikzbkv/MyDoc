import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi, useClinics } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import type { Appointment, Protocol } from '@/lib/types';
import { Card, Empty, ErrorState, Icon, IconBubble, Loading, Row, Screen, Section, Segmented, T } from '@/ui/components';
import { AppointmentCard, assignDocs } from '@/ui/domain';
import { AppHeader } from '@/ui/header';
import { colors, radius } from '@/ui/theme';

export default function Appointments() {
  const clinics = useClinics('patient');
  const q = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments', { refetchOnFocus: true });
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const protocols = useApi<Protocol[]>('/patient/protocols', { refetchOnFocus: true });
  const clinic = clinics.selected;
  const list = (q.data?.[tab] ?? []).filter((a) => a.branchId === clinic?.id);
  const docs = assignDocs(q.data?.past ?? [], protocols.data);
  const wait = useApi<{ id: number; branchId: number; serviceName: string; staffName: string; beforeDate: string; foundDate: string | null; serviceId: number; staffId: number }[]>(
    '/patient/waitlist',
    { refetchOnFocus: true },
  );
  const myWait = (wait.data ?? []).filter((w) => w.branchId === clinic?.id);
  const book = () => clinic && router.push({ pathname: '/book', params: { branchId: String(clinic.id) } });

  return (
    <Screen edges={['top']} tabs header={<AppHeader role="patient" title="МОИ ЗАПИСИ" />} refreshing={q.refreshing} onRefresh={q.refresh}>
      <Pressable onPress={book} style={({ pressed }) => [{ borderRadius: radius.xl, overflow: 'hidden' }, pressed && { opacity: 0.9 }]}>
        <LinearGradient colors={['#2457E6', '#3FA7F0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 18 }}>
          <Row gap={14}>
            <View style={{ width: 56, height: 56, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="calendar-plus" size={28} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="h2" color="#fff">Записаться на приём</T>
            </View>
            <Icon name="chevron-right" size={22} color="#fff" />
          </Row>
        </LinearGradient>
      </Pressable>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { key: 'upcoming', label: `Предстоящие${q.data ? ` · ${q.data.upcoming.filter((a) => a.branchId === clinic?.id).length}` : ''}` },
          { key: 'past', label: 'История' },
        ]}
      />
      {q.loading && !q.data ? <Loading text="Загружаем записи…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && !list.length ? (
        <Empty
          icon={tab === 'upcoming' ? 'calendar' : 'clock'}
          title={tab === 'upcoming' ? 'Нет предстоящих записей' : 'История посещений пуста'}
          text={clinic ? `Филиал: ${clinic.name}` : undefined}
        />
      ) : null}
      {list.map((a) => (
        <AppointmentCard
          key={a.id}
          a={a}
          onPress={() => router.push(`/appointment/${a.id}`)}
          docs={tab === 'past' ? docs.get(a.id) : undefined}
          onDoc={(p) => router.push(`/protocol/${p.id}`)}
        />
      ))}

      {tab === 'upcoming' && myWait.length ? (
        <Section title="Лист ожидания">
          {myWait.map((w) => (
            <Card key={w.id} style={{ gap: 6 }}>
              <Row gap={12}>
                <IconBubble name="bell-ring" size={42} bg={w.foundDate ? colors.successSoft : colors.skySoft} color={w.foundDate ? colors.success : '#0B7DB8'} />
                <View style={{ flex: 1 }}>
                  <T variant="h3" numberOfLines={2}>{w.serviceName}</T>
                  <T variant="small">{w.staffName} · раньше {fmtDate(w.beforeDate)}</T>
                  {w.foundDate ? <T variant="small" color={colors.success}>Есть время: {fmtDate(w.foundDate)}</T> : <T variant="small">Ищем свободное время…</T>}
                </View>
                <Pressable
                  hitSlop={8}
                  onPress={async () => {
                    await api(`/patient/waitlist?id=${w.id}`, { method: 'DELETE' }).catch(() => undefined);
                    wait.reload();
                  }}
                >
                  <Icon name="x" size={20} color={colors.faint} />
                </Pressable>
              </Row>
              {w.foundDate && clinic ? (
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/book', params: { branchId: String(clinic.id), serviceId: String(w.serviceId), serviceName: w.serviceName, staffId: String(w.staffId), staffName: w.staffName } })
                  }
                >
                  <T variant="label" color={colors.primary}>Записаться на это время →</T>
                </Pressable>
              ) : null}
            </Card>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
