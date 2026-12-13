import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';

import { useApi, useAuth, useClinics } from '@/lib/auth';
import { addDays, dayNum, fmtDate, todayKz, weekday } from '@/lib/format';
import type { Appointment } from '@/lib/types';
import { Empty, ErrorState, Loading, Notice, Row, Screen, ScrollChips, Section, T } from '@/ui/components';
import { tr } from '@/lib/i18n';
import { AppointmentCard } from '@/ui/domain';
import { AppHeader } from '@/ui/header';
import { colors, radius } from '@/ui/theme';

interface Schedule {
  date: string;
  appointments: Appointment[];
  summary: { total: number; cancelled: number; done: number; minutes: number };
  workHours: { from: number; to: number }[];
  extra: Record<string, { confirm: 'yes' | 'no' | null; arrived: boolean; questionnaire: boolean; protocolDone: boolean }>;
  unfilled: number;
}

type Tag = { label: string; tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'sky' };
function tagsOf(a: Appointment, x?: Schedule['extra'][string]): Tag[] {
  if (!x || a.cancelled) return [];
  const t: Tag[] = [];
  if (x.arrived) t.push({ label: 'В клинике', tone: 'success' });
  else if (x.confirm === 'yes') t.push({ label: 'Подтвердил визит', tone: 'sky' });
  if (x.questionnaire) t.push({ label: 'Анкета', tone: 'info' });
  if (x.protocolDone) t.push({ label: 'Протокол ✓', tone: 'success' });
  else if (a.end < Date.now() / 1000 && a.status !== 3) t.push({ label: 'Протокол не заполнен', tone: 'warning' });
  return t;
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T variant="h2" color="#fff">{value}</T>
      <T variant="small" color="rgba(255,255,255,0.8)">{label}</T>
    </View>
  );
}

export default function DoctorSchedule() {
  const { user } = useAuth();
  const clinics = useClinics('doctor');
  const clinic = clinics.selected;
  const [date, setDate] = useState(todayKz());
  const days = useMemo(() => Array.from({ length: 17 }, (_, i) => addDays(todayKz(), i - 3)), []);
  const q = useApi<Schedule>(clinic ? `/doctor/schedule?branch_id=${clinic.id}&date=${date}` : null, { refetchOnFocus: true });
  const isToday = date === todayKz();

  return (
    <Screen edges={['top']} tabs header={<AppHeader role="doctor" />} refreshing={q.refreshing} onRefresh={q.refresh}>
      <View>
        <T variant="small">Добрый день,</T>
        <T variant="h1">{user?.doctorName}</T>
      </View>

      {clinics.loading ? <Loading text="Загружаем доступные клиники…" /> : null}
      {clinics.error ? <ErrorState message={clinics.error} onRetry={clinics.reload} /> : null}

      <ScrollChips>
        {days.map((d) => {
          const active = d === date;
          return (
            <Pressable
              key={d}
              onPress={() => setDate(d)}
              style={{ width: 52, paddingVertical: 9, borderRadius: radius.md, alignItems: 'center', backgroundColor: active ? colors.primary : colors.card, borderWidth: 1.5, borderColor: active ? colors.primary : d === todayKz() ? colors.sky : 'transparent' }}
            >
              <T variant="small" color={active ? 'rgba(255,255,255,0.8)' : colors.muted}>{weekday(d)}</T>
              <T variant="h3" color={active ? '#fff' : colors.text}>{dayNum(d)}</T>
            </Pressable>
          );
        })}
      </ScrollChips>

      {q.data ? (
        <LinearGradient colors={['#1C47CF', '#2F7BEA', '#4DBDF3']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 18 }}>
          <T variant="small" color="rgba(255,255,255,0.85)">{isToday ? 'Сегодня' : fmtDate(date)} · {clinic?.name}</T>
          <Row style={{ marginTop: 6 }}>
            <Stat value={q.data.summary.total} label="приёмов" />
            <Stat value={q.data.summary.done} label="пришли" />
            <Stat value={`${Math.round(q.data.summary.minutes / 6) / 10} ч`} label="загрузка" />
            <Stat value={q.data.summary.cancelled} label="отмен" />
          </Row>
        </LinearGradient>
      ) : null}

      {q.data?.unfilled ? (
        <Notice tone="warning" icon="notebook" text={tr('Незаполненных протоколов за день: {0}. Откройте приём и заполните протокол.', q.data.unfilled)} />
      ) : null}

      <Section title="Записи пациентов">
        {q.loading && !q.data ? <Loading /> : null}
        {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
        {q.data && !q.data.appointments.length ? <Empty icon="coffee" title="Записей нет" text="На выбранный день в этой клинике приёмов нет." /> : null}
        {q.data?.appointments.map((a) => (
          <AppointmentCard
            key={a.id}
            a={a}
            showPatient
            tags={tagsOf(a, q.data?.extra[String(a.id)])}
            onPress={() => router.push({ pathname: '/doctor-patient/[id]', params: { id: String(a.patientId), branchId: String(a.branchId), recordId: String(a.id) } })}
          />
        ))}
      </Section>
    </Screen>
  );
}
