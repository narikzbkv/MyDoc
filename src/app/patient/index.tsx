import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useApi, useAuth, useClinics } from '@/lib/auth';
import { relative } from '@/lib/format';
import { prepFor } from '@/lib/prep';
import type { Appointment, Protocol } from '@/lib/types';
import { Button, Card, ErrorState, Ionicons, Loading, Notice, Row, Screen, Section, T, type IconName } from '@/ui/components';
import { AppointmentCard, ClinicSwitcher, ProtocolCard } from '@/ui/domain';
import { colors } from '@/ui/theme';

function Tile({ icon, title, onPress }: { icon: IconName; title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 14 }}>
        <Ionicons name={icon} size={24} color={colors.navy} />
        <T variant="small" color={colors.text} style={{ fontWeight: '600' }}>{title}</T>
      </Card>
    </Pressable>
  );
}

export default function PatientHome() {
  const { user } = useAuth();
  const clinics = useClinics('patient');
  const appts = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments', { refetchOnFocus: true });
  const protocols = useApi<Protocol[]>('/patient/protocols');
  const clinic = clinics.selected;

  const next = appts.data?.upcoming.filter((a) => a.branchId === clinic?.id) ?? [];
  const lastProtocol = protocols.data?.find((p) => p.branchId === clinic?.id);
  const firstName = (user?.patientName ?? '').split(' ')[1] || user?.patientName || '';

  return (
    <Screen edges={['top']} refreshing={appts.refreshing} onRefresh={() => { appts.refresh(); protocols.refresh(); clinics.refresh(); }}>
      <View style={{ gap: 2, marginTop: 8 }}>
        <T variant="small">Здравствуйте,</T>
        <T variant="h1">{firstName} 👋</T>
      </View>

      {clinics.loading ? <Loading text="Загружаем клиники…" /> : null}
      {clinics.error ? <ErrorState message={clinics.error} onRetry={clinics.reload} /> : null}
      <ClinicSwitcher clinics={clinics.list} selectedId={clinic?.id} onSelect={clinics.select} />

      {clinic ? (
        <Card style={{ backgroundColor: colors.navy, gap: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T variant="small" color="#C9D2E6">Клиника</T>
              <T variant="h2" color="#fff">{clinic.name}</T>
              <T variant="small" color="#C9D2E6">{clinic.legalName}</T>
            </View>
            <Ionicons name="business" size={34} color={colors.rose} />
          </Row>
          <Button
            title="Записаться на приём"
            icon="add-circle-outline"
            onPress={() => router.push({ pathname: '/book', params: { branchId: String(clinic.id) } })}
            variant="accent"
          />
        </Card>
      ) : null}

      <Row gap={10}>
        <Tile icon="calendar-outline" title="Записи" onPress={() => router.push('/patient/appointments')} />
        <Tile icon="document-text-outline" title="Медкарта" onPress={() => router.push('/patient/records')} />
        <Tile icon="wallet-outline" title="Финансы" onPress={() => router.push('/patient/finance')} />
      </Row>

      <Section title="Ближайший приём">
        {appts.loading ? <Loading /> : null}
        {appts.error ? <ErrorState message={appts.error} onRetry={appts.reload} /> : null}
        {appts.data && !next.length ? (
          <Card>
            <T variant="small">В этой клинике нет предстоящих записей.</T>
          </Card>
        ) : null}
        {next[0] ? (
          <>
            <AppointmentCard a={next[0]} onPress={() => router.push(`/appointment/${next[0].id}`)} />
            <Notice
              icon="checkmark-done-outline"
              text={`${relative(next[0].start)}. Подготовка: ${((t) => t.charAt(0).toLowerCase() + t.slice(1))(prepFor(next[0].services.map((s) => s.name))[0].items[0])}`}
            />
          </>
        ) : null}
        {next.length > 1 ? <Button title={`Ещё записей: ${next.length - 1}`} variant="ghost" onPress={() => router.push('/patient/appointments')} /> : null}
      </Section>

      {lastProtocol ? (
        <Section title="Последнее заключение">
          <ProtocolCard p={lastProtocol} onPress={() => router.push(`/protocol/${lastProtocol.id}`)} />
        </Section>
      ) : null}
    </Screen>
  );
}
