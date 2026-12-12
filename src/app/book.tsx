import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi, useClinics } from '@/lib/auth';
import { dayNum, fmtDate, fmtDateShort, money, weekday } from '@/lib/format';
import { prepFor } from '@/lib/prep';
import type { BookingService, BookingStaff } from '@/lib/types';
import {
  Badge, Button, Card, Empty, ErrorState, InfoLine, Input, Ionicons, Loading, Notice, Row, Screen, ScrollChips, Section, T,
} from '@/ui/components';
import { Avatar } from '@/ui/domain';
import { colors, radius } from '@/ui/theme';

type Step = 'clinic' | 'service' | 'staff' | 'time' | 'confirm' | 'done';

interface Slots { date: string | null; availableDates: string[]; durationSec: number; times: string[] }

export default function Book() {
  const p = useLocalSearchParams<{ branchId?: string; serviceId?: string; serviceName?: string; staffId?: string; staffName?: string; rescheduleId?: string }>();
  const reschedule = p.rescheduleId ? Number(p.rescheduleId) : null;
  const clinics = useClinics('patient');

  const [branchId, setBranchId] = useState<number | null>(p.branchId ? Number(p.branchId) : null);
  const [service, setService] = useState<Pick<BookingService, 'id' | 'name'> & Partial<BookingService> | null>(
    p.serviceId ? { id: Number(p.serviceId), name: p.serviceName ?? '' } : null,
  );
  const [staff, setStaff] = useState<Pick<BookingStaff, 'id' | 'fullname'> & Partial<BookingStaff> | null>(
    p.staffId ? { id: Number(p.staffId), fullname: p.staffName ?? '' } : null,
  );
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(!branchId ? 'clinic' : !service ? 'service' : !staff ? 'staff' : 'time');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ day: string; time_from: string; time_to?: string } | null>(null);
  const [idemKey] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const clinic = clinics.list.find((c) => c.id === branchId);
  const services = useApi<{ categories: { id: number; name: string }[]; services: BookingService[] }>(
    step === 'service' && branchId ? `/booking/services?branch_id=${branchId}` : null,
  );
  const staffQ = useApi<BookingStaff[]>(step === 'staff' && branchId && service ? `/booking/staff?branch_id=${branchId}&service_id=${service.id}` : null);
  const slots = useApi<Slots>(
    step === 'time' && branchId && service && staff
      ? `/booking/slots?branch_id=${branchId}&service_id=${service.id}&staff_id=${staff.id}${date ? `&date=${date}` : ''}`
      : null,
  );

  const grouped = useMemo(() => {
    const d = services.data;
    if (!d) return [];
    const term = search.trim().toLowerCase();
    return d.categories
      .map((c) => ({ ...c, items: d.services.filter((s) => s.cat_id === c.id && (!term || s.name.toLowerCase().includes(term))) }))
      .filter((c) => c.items.length);
  }, [services.data, search]);

  const back = () => {
    setError(null);
    if (step === 'confirm') setStep('time');
    else if (step === 'time' && !reschedule) setStep('staff');
    else if (step === 'staff') setStep('service');
    else if (step === 'service' && !p.branchId) setStep('clinic');
    else router.back();
  };

  const submit = async () => {
    if (!branchId || !service || !staff || !time) return;
    const day = date ?? slots.data?.date;
    if (!day) return;
    setBusy(true);
    setError(null);
    try {
      if (reschedule) {
        const r = await api<{ day: string; time_from: string }>(`/patient/appointments/${reschedule}`, {
          method: 'PATCH',
          body: { day, time_from: time, master_id: staff.id },
        });
        setResult(r);
      } else {
        const r = await api<{ day: string; time_from: string; time_to: string }>('/booking/create', {
          method: 'POST',
          body: { branch_id: branchId, service_id: service.id, staff_id: staff.id, day, time_from: time, idempotency_key: idemKey },
        });
        setResult(r);
      }
      setStep('done');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const title = reschedule ? 'Перенос записи' : 'Запись на приём';
  const stepNo = { clinic: 1, service: 2, staff: 3, time: 4, confirm: 5, done: 5 }[step];

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen>
        {step !== 'done' ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={back} hitSlop={10}>
              <Row gap={4}>
                <Ionicons name="chevron-back" size={18} color={colors.primary} />
                <T color={colors.primary}>Назад</T>
              </Row>
            </Pressable>
            <T variant="small">Шаг {stepNo} из 5</T>
          </Row>
        ) : null}

        {/* Сводка выбора */}
        {step !== 'clinic' && step !== 'done' ? (
          <Card style={{ gap: 6 }}>
            {clinic ? <InfoLine icon="business-outline" text={`${clinic.name} · ${clinic.legalName}`} color={colors.text} /> : null}
            {service && step !== 'service' ? <InfoLine icon="medkit-outline" text={service.name} color={colors.text} /> : null}
            {staff && (step === 'time' || step === 'confirm') ? <InfoLine icon="person-outline" text={staff.fullname} color={colors.text} /> : null}
          </Card>
        ) : null}

        {step === 'clinic' ? (
          <Section title="Выберите клинику">
            {clinics.loading ? <Loading /> : null}
            {clinics.list.map((c) => (
              <Card key={c.id} onPress={() => { setBranchId(c.id); clinics.select(c.id); setStep('service'); }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <T variant="h3">{c.name}</T>
                    <T variant="small">{c.legalName}</T>
                  </View>
                  {c.hasRecords ? <Badge label="Вы наблюдаетесь" tone="success" /> : null}
                </Row>
              </Card>
            ))}
          </Section>
        ) : null}

        {step === 'service' ? (
          <Section title="Выберите услугу">
            <Input placeholder="Поиск услуги" value={search} onChangeText={setSearch} />
            {services.loading ? <Loading text="Загружаем услуги с свободными окнами…" /> : null}
            {services.error ? <ErrorState message={services.error} onRetry={services.reload} /> : null}
            {services.data && !grouped.length ? <Empty title="Нет услуг для онлайн-записи" text="Попробуйте другую клинику или позвоните в регистратуру." /> : null}
            {grouped.map((c) => (
              <View key={c.id} style={{ gap: 8 }}>
                <T variant="label">{c.name.toUpperCase()}</T>
                {c.items.map((s) => (
                  <Card key={s.id} onPress={() => { setService(s); setStaff(null); setStep('staff'); }}>
                    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <T variant="h3">{s.name}</T>
                        <T variant="small">{Math.round(s.duration / 60)} мин · ближайшая дата {fmtDateShort(s.first_date)}</T>
                      </View>
                      <T variant="h3" color={colors.navy}>
                        {s.minCost !== s.maxCost ? `от ${money(s.minCost)}` : money(s.cost)}
                      </T>
                    </Row>
                  </Card>
                ))}
              </View>
            ))}
          </Section>
        ) : null}

        {step === 'staff' ? (
          <Section title="Выберите врача">
            {staffQ.loading ? <Loading /> : null}
            {staffQ.error ? <ErrorState message={staffQ.error} onRetry={staffQ.reload} /> : null}
            {staffQ.data && !staffQ.data.length ? <Empty title="Нет врачей со свободным временем" /> : null}
            {staffQ.data?.map((d) => (
              <Card key={d.id} onPress={() => { setStaff(d); setDate(null); setTime(null); setStep('time'); }}>
                <Row gap={12}>
                  <Avatar name={d.fullname} size={44} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="h3">{d.fullname}</T>
                    <T variant="small">{d.position}</T>
                    {d.rating ? <T variant="small">★ {d.rating} · отзывов {d.reviews_count}</T> : null}
                  </View>
                  {d.cost ? <T variant="h3" color={colors.navy}>{money(d.cost)}</T> : null}
                </Row>
              </Card>
            ))}
          </Section>
        ) : null}

        {step === 'time' ? (
          <Section title="Дата и время">
            {slots.loading && !slots.data ? <Loading text="Ищем свободное время…" /> : null}
            {slots.error ? <ErrorState message={slots.error} onRetry={slots.reload} /> : null}
            {slots.data ? (
              <>
                <ScrollChips>
                  {slots.data.availableDates.map((d) => {
                    const active = d === (date ?? slots.data?.date);
                    return (
                      <Pressable
                        key={d}
                        onPress={() => { setDate(d); setTime(null); }}
                        style={{ width: 58, paddingVertical: 10, borderRadius: radius.md, alignItems: 'center', backgroundColor: active ? colors.navy : '#fff', borderWidth: 1, borderColor: active ? colors.navy : colors.border }}
                      >
                        <T variant="small" color={active ? '#C9D2E6' : colors.muted}>{weekday(d)}</T>
                        <T variant="h3" color={active ? '#fff' : colors.text}>{dayNum(d)}</T>
                      </Pressable>
                    );
                  })}
                </ScrollChips>
                {slots.loading ? <Loading /> : !slots.data.times.length ? (
                  <Empty icon="time-outline" title="На этот день нет свободного времени" text="Выберите другую дату" />
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {slots.data.times.map((t) => (
                      <Pressable
                        key={t}
                        onPress={() => setTime(t)}
                        style={{ width: '22.5%', paddingVertical: 11, borderRadius: radius.sm, alignItems: 'center', backgroundColor: time === t ? colors.navy : '#fff', borderWidth: 1, borderColor: time === t ? colors.navy : colors.border }}
                      >
                        <T variant="h3" color={time === t ? '#fff' : colors.text}>{t}</T>
                      </Pressable>
                    ))}
                  </View>
                )}
                <Button title="Продолжить" disabled={!time} onPress={() => setStep('confirm')} />
              </>
            ) : null}
          </Section>
        ) : null}

        {step === 'confirm' && service && staff && time ? (
          <Section title={reschedule ? 'Подтвердите перенос' : 'Подтвердите запись'}>
            <Card style={{ gap: 10 }}>
              <InfoLine icon="calendar-outline" text={`${fmtDate(date ?? slots.data?.date ?? '')}, ${time}`} color={colors.text} />
              <InfoLine icon="medkit-outline" text={service.name} color={colors.text} />
              <InfoLine icon="person-outline" text={staff.fullname} color={colors.text} />
              {clinic ? <InfoLine icon="business-outline" text={clinic.name} color={colors.text} /> : null}
              {staff.cost || service.cost ? <InfoLine icon="cash-outline" text={`Стоимость: ${money(staff.cost ?? service.cost ?? 0)}`} color={colors.text} /> : null}
            </Card>
            <Notice text="Запись сохранится в MyDoc. Подтверждение и напоминания придут в WhatsApp — так же, как при записи через регистратуру." />
            {error ? <Notice tone="warning" icon="alert-circle-outline" text={error} /> : null}
            <Button title={reschedule ? 'Перенести' : 'Записаться'} onPress={submit} loading={busy} icon="checkmark" />
          </Section>
        ) : null}

        {step === 'done' && result ? (
          <View style={{ gap: 14 }}>
            <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="checkmark" size={36} color={colors.success} />
              </View>
              <T variant="h2">{reschedule ? 'Запись перенесена' : 'Вы записаны!'}</T>
              <T style={{ textAlign: 'center' }}>
                {fmtDate(result.day)}, {result.time_from}
                {'\n'}
                {service?.name}
                {'\n'}
                {staff?.fullname}
              </T>
            </Card>
            <Section title="Как подготовиться">
              {prepFor([service?.name ?? '']).map((m) => (
                <Card key={m.title}>
                  <T variant="h3">{m.title}</T>
                  {m.items.map((i) => (
                    <InfoLine key={i} icon="checkmark-circle-outline" text={i} color={colors.text} />
                  ))}
                </Card>
              ))}
            </Section>
            <Button title="Мои записи" onPress={() => router.replace('/patient/appointments')} />
            <Button title="На главную" variant="ghost" onPress={() => router.replace('/patient')} />
          </View>
        ) : null}
      </Screen>
    </>
  );
}
