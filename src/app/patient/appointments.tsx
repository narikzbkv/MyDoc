import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useApi, useClinics } from '@/lib/auth';
import type { Appointment } from '@/lib/types';
import { Button, Empty, ErrorState, Loading, Screen, T } from '@/ui/components';
import { AppointmentCard, ClinicSwitcher } from '@/ui/domain';
import { colors, radius } from '@/ui/theme';

export default function Appointments() {
  const clinics = useClinics('patient');
  const q = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments', { refetchOnFocus: true });
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const clinic = clinics.selected;
  const list = (q.data?.[tab] ?? []).filter((a) => a.branchId === clinic?.id);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <ClinicSwitcher clinics={clinics.list} selectedId={clinic?.id} onSelect={clinics.select} />
      <View style={{ flexDirection: 'row', backgroundColor: '#E6EAF2', borderRadius: radius.md, padding: 4 }}>
        {(['upcoming', 'past'] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, paddingVertical: 10, borderRadius: radius.sm, alignItems: 'center', backgroundColor: tab === t ? '#fff' : 'transparent' }}>
            <T variant="h3" color={tab === t ? colors.navy : colors.muted}>{t === 'upcoming' ? 'Предстоящие' : 'История'}</T>
          </Pressable>
        ))}
      </View>
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && !list.length ? (
        <Empty
          icon="calendar-clear-outline"
          title={tab === 'upcoming' ? 'Нет предстоящих записей' : 'История посещений пуста'}
          text={clinic ? `Клиника: ${clinic.name}` : undefined}
        />
      ) : null}
      {list.map((a) => (
        <AppointmentCard key={a.id} a={a} onPress={() => router.push(`/appointment/${a.id}`)} />
      ))}
      {clinic ? (
        <Button title="Новая запись" icon="add" onPress={() => router.push({ pathname: '/book', params: { branchId: String(clinic.id) } })} />
      ) : null}
    </Screen>
  );
}
