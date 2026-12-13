import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { api } from '@/lib/api';
import { useApi } from '@/lib/auth';
import { fmtDate, fmtPhone } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { Appointment, Protocol } from '@/lib/types';
import { Button, Card, Empty, ErrorState, InfoLine, Loading, Notice, Row, Screen, Section, Segmented, T } from '@/ui/components';
import { AppointmentCard, Avatar, ProtocolCard } from '@/ui/domain';
import { colors } from '@/ui/theme';

interface CardData {
  patient: { id: number; fio: string; dob: string; age: number | null; sex: string; phone: string; iin: string; address: string; note: string };
  history: Appointment[];
  protocols: Protocol[];
  questionnaires: { recordId: number; date: string; time: string; doctorName: string; at: number | null; q: Record<string, string> }[];
  followups: { id: number; dueDate: string; note: string; done: boolean }[];
}

const Q_LABELS: [string, string][] = [
  ['complaints', 'Жалобы'],
  ['since', 'Как давно'],
  ['meds', 'Лекарства'],
  ['allergies', 'Аллергии'],
  ['chronic', 'Хронические заболевания'],
  ['notes', 'Дополнительно'],
];

export default function DoctorPatient() {
  const { id, branchId, recordId } = useLocalSearchParams<{ id: string; branchId?: string; recordId?: string }>();
  const q = useApi<CardData>(`/doctor/patients/${id}`, { refetchOnFocus: true });
  const [tab, setTab] = useState<'history' | 'protocols'>('protocols');
  const d = q.data;
  const [chatBusy, setChatBusy] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const openChat = async () => {
    if (!d) return;
    setChatBusy(true);
    setChatErr(null);
    try {
      const r = await api<{ id: number }>('/chats/open', {
        method: 'POST',
        body: { patient_id: d.patient.id, branch_id: Number(branchId) || d.history[0]?.branchId },
      });
      router.push({ pathname: '/chat/[id]', params: { id: String(r.id), title: d.patient.fio } });
    } catch (e) {
      setChatErr((e as Error).message);
    } finally {
      setChatBusy(false);
    }
  };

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
              <InfoLine icon="shield" text={`ИИН: ${d.patient.iin || '—'}`} color={colors.text} />
              <InfoLine icon="phone" text={fmtPhone(d.patient.phone)} color={colors.text} />
              {d.patient.address ? <InfoLine icon="pin" text={d.patient.address} /> : null}
              {d.patient.note ? <InfoLine icon="alert" text={d.patient.note} color={colors.warning} /> : null}
            </Card>

            {d.questionnaires.slice(0, 2).map((x) => (
              <Card key={x.recordId} tone={colors.primarySoft} style={{ gap: 6 }}>
                <T variant="h3">Анкета перед приёмом {fmtDate(x.date)}, {x.time}</T>
                {Q_LABELS.filter(([k]) => x.q[k]).map(([k, label]) => (
                  <View key={k}>
                    <T variant="label">{label}</T>
                    <T>{x.q[k]}</T>
                  </View>
                ))}
              </Card>
            ))}
            {d.followups.filter((f) => !f.done).map((f) => (
              <Notice key={f.id} icon="calendar-clock" text={`${tr('Контрольный визит назначен до')} ${fmtDate(f.dueDate)}${f.note ? ` · ${f.note}` : ''}`} />
            ))}

            <Button
              title="Заполнить протокол"
              icon="notebook"
              onPress={() =>
                router.push({
                  pathname: '/protocol-new',
                  params: { patientId: String(d.patient.id), patientName: d.patient.fio, branchId: branchId ?? String(d.history[0]?.branchId ?? ''), recordId: recordId ?? '' },
                })
              }
            />

            <Button title="Написать пациенту" icon="chat" variant="secondary" loading={chatBusy} onPress={openChat} />
            {chatErr ? <Notice tone="warning" icon="alert" text={chatErr} /> : null}

            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { key: 'protocols', label: `Протоколы (${d.protocols.length})` },
                { key: 'history', label: `Обращения (${d.history.length})` },
              ]}
            />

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
