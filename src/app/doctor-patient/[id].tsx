import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useApi } from '@/lib/auth';
import { fmtPhone } from '@/lib/format';
import type { Appointment, Protocol } from '@/lib/types';
import { Button, Card, Empty, ErrorState, InfoLine, Loading, Row, Screen, Section, T } from '@/ui/components';
import { AppointmentCard, Avatar, ProtocolCard } from '@/ui/domain';
import { colors, radius } from '@/ui/theme';

interface CardData {
  patient: { id: number; fio: string; dob: string; age: number | null; sex: string; phone: string; iin: string; address: string; note: string };
  history: Appointment[];
  protocols: Protocol[];
}

export default function DoctorPatient() {
  const { id, branchId, recordId } = useLocalSearchParams<{ id: string; branchId?: string; recordId?: string }>();
  const q = useApi<CardData>(`/doctor/patients/${id}`, { refetchOnFocus: true });
  const [tab, setTab] = useState<'history' | 'protocols'>('protocols');
  const d = q.data;

  return (
    <>
      <Stack.Screen options={{ title: d?.patient.fio.split(' ').slice(0, 2).join(' ') ?? 'Карточка пациента' }} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        {q.loading && !d ? <Loading text="Открываем карточку…" /> : null}
        {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
        {d ? (
          <>
            <Card style={{ gap: 10 }}>
              <Row gap={12}>
                <Avatar name={d.patient.fio} />
                <View style={{ flex: 1 }}>
                  <T variant="h3">{d.patient.fio}</T>
                  <T variant="small">
                    {d.patient.age !== null ? `${d.patient.age} лет · ` : ''}
                    {d.patient.dob}
                  </T>
                </View>
              </Row>
              <InfoLine icon="id-card-outline" text={`ИИН: ${d.patient.iin || '—'}`} color={colors.text} />
              <InfoLine icon="call-outline" text={fmtPhone(d.patient.phone)} color={colors.text} />
              {d.patient.address ? <InfoLine icon="location-outline" text={d.patient.address} /> : null}
              {d.patient.note ? <InfoLine icon="alert-circle-outline" text={d.patient.note} color={colors.warning} /> : null}
            </Card>

            <Button
              title="Заполнить протокол"
              icon="create-outline"
              onPress={() =>
                router.push({
                  pathname: '/protocol-new',
                  params: { patientId: String(d.patient.id), patientName: d.patient.fio, branchId: branchId ?? String(d.history[0]?.branchId ?? ''), recordId: recordId ?? '' },
                })
              }
            />

            <View style={{ flexDirection: 'row', backgroundColor: '#E6EAF2', borderRadius: radius.md, padding: 4 }}>
              {(['protocols', 'history'] as const).map((t) => (
                <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, paddingVertical: 10, borderRadius: radius.sm, alignItems: 'center', backgroundColor: tab === t ? '#fff' : 'transparent' }}>
                  <T variant="h3" color={tab === t ? colors.navy : colors.muted}>
                    {t === 'protocols' ? `Протоколы (${d.protocols.length})` : `Обращения (${d.history.length})`}
                  </T>
                </Pressable>
              ))}
            </View>

            {tab === 'protocols' ? (
              <Section title="Заключения и протоколы">
                {!d.protocols.length ? <Empty title="Протоколов нет" /> : null}
                {d.protocols.map((p) => (
                  <ProtocolCard key={p.id} p={p} onPress={() => router.push({ pathname: '/protocol/[id]', params: { id: p.id, patientId: String(d.patient.id) } })} />
                ))}
              </Section>
            ) : (
              <Section title="История обращений">
                {!d.history.length ? <Empty title="Обращений нет" /> : null}
                {d.history.map((a) => (
                  <AppointmentCard key={a.id} a={a} />
                ))}
              </Section>
            )}
          </>
        ) : null}
      </Screen>
    </>
  );
}
