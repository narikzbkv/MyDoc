import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi } from '@/lib/auth';
import { fmtDate, money, relative } from '@/lib/format';
import { prepFor } from '@/lib/prep';
import type { Appointment, Protocol } from '@/lib/types';
import { Badge, Button, Card, ErrorState, InfoLine, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { ProtocolCard, statusTone } from '@/ui/domain';
import { VisitActions } from '@/ui/visit';
import { tr } from '@/lib/i18n';
import { colors } from '@/ui/theme';

function confirm(title: string, message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(`${tr(title)}\n${message}`) ?? true);
  return new Promise((resolve) =>
    Alert.alert(tr(title), message, [
      { text: tr('Нет'), style: 'cancel', onPress: () => resolve(false) },
      { text: tr('Да, отменить'), style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export default function AppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments', { refetchOnFocus: true });
  const protocols = useApi<Protocol[]>('/patient/protocols');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const a = [...(q.data?.upcoming ?? []), ...(q.data?.past ?? [])].find((x) => String(x.id) === id);
  const related = (protocols.data ?? []).filter((p) => a && p.branchId === a.branchId && (p.recordId === a.id || p.date === a.date));

  const cancel = async () => {
    if (!a || !(await confirm('Отменить запись?', `${fmtDate(a.date)}, ${a.timeFrom}. ${tr('Время освободится для других пациентов.')}`))) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/patient/appointments/${a.id}`, { method: 'DELETE' });
      await q.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (q.loading && !q.data) return <Screen><Loading /></Screen>;
  if (q.error) return <Screen><ErrorState message={q.error} onRetry={q.reload} /></Screen>;
  if (!a) return <Screen><ErrorState message="Запись не найдена" /></Screen>;

  const mainService = a.services[0];
  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Badge label={a.statusLabel} tone={statusTone(a)} />
          {a.upcoming ? <T variant="small">{relative(a.start)}</T> : null}
        </Row>
        <T variant="h2">{fmtDate(a.date)}</T>
        <T variant="h3" color={colors.primaryDark}>{a.timeFrom}–{a.timeTo} · {a.durationMin} мин</T>
        <InfoLine icon="user" text={`${a.doctorName}${a.doctorPosition ? `, ${a.doctorPosition}` : ''}`} color={colors.text} />
        <InfoLine icon="hospital" text={a.branchName} color={colors.text} />
      </Card>

      <VisitActions a={a} onCancel={cancel} />

      <Section title="Услуги">
        <Card>
          {a.services.map((s) => (
            <Row key={s.id} style={{ justifyContent: 'space-between' }}>
              <T style={{ flex: 1 }}>{s.name}</T>
              <T variant="h3">{money(s.cost)}</T>
            </Row>
          ))}
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3">Итого</T>
            <T variant="h3" color={colors.primaryDark}>{money(a.totalCost)}</T>
          </Row>
        </Card>
      </Section>

      {a.upcoming ? (
        <Section title="Подготовка к визиту">
          {prepFor(a.services.map((s) => s.name)).map((m) => (
            <Card key={m.title}>
              <T variant="h3">{m.title}</T>
              {m.items.map((i) => (
                <InfoLine key={i} icon="circle-check" text={i} color={colors.text} />
              ))}
            </Card>
          ))}
        </Section>
      ) : null}

      {related.length ? (
        <Section title="Протоколы и документы приёма">
          {related.map((p) => (
            <ProtocolCard key={p.id} p={p} onPress={() => router.push(`/protocol/${p.id}`)} />
          ))}
        </Section>
      ) : null}

      {error ? <Notice tone="warning" icon="alert" text={error} /> : null}

      {a.upcoming ? (
        <View style={{ gap: 10 }}>
          <Button
            title="Перенести"
            icon="repeat"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/book',
                params: {
                  branchId: String(a.branchId), serviceId: String(mainService?.id ?? ''), serviceName: mainService?.name ?? '',
                  staffId: String(a.doctorId), staffName: a.doctorName, rescheduleId: String(a.id),
                },
              })
            }
          />
          <Button title="Написать врачу" icon="chat" variant="secondary" onPress={() => router.push('/chats')} />
          <Button title="Отменить запись" icon="calendar-x" variant="danger" loading={busy} onPress={cancel} />
        </View>
      ) : mainService ? (
        <Button
          title="Записаться снова"
          icon="repeat"
          onPress={() =>
            router.push({
              pathname: '/book',
              params: { branchId: String(a.branchId), serviceId: String(mainService.id), serviceName: mainService.name, staffId: String(a.doctorId), staffName: a.doctorName },
            })
          }
        />
      ) : null}
    </Screen>
  );
}
