import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi, useClinics } from '@/lib/auth';
import { dayNum, fmtDate, fmtDateShort, money, weekday } from '@/lib/format';
import { prepFor } from '@/lib/prep';
import type { BookingService, BookingStaff } from '@/lib/types';
import {
  Button, Card, Empty, ErrorState, Icon, IconBubble, InfoLine, Input, Loading, Notice, Row, Screen, ScrollChips, Section, T,
} from '@/ui/components';
import { Avatar } from '@/ui/domain';
import { categoryIcon } from '@/ui/icons';
import { colors, radius } from '@/ui/theme';

type Step = 'service' | 'staff' | 'time' | 'confirm' | 'done';
interface Slots { date: string | null; availableDates: string[]; durationSec: number; times: string[] }

const STEPS: Step[] = ['service', 'staff', 'time', 'confirm'];
const STEP_TITLE: Record<Step, string> = { service: 'Услуга', staff: 'Врач', time: 'Время', confirm: 'Проверка', done: '' };

export default function Book() {
  const p = useLocalSearchParams<{
    branchId?: string; serviceId?: string; serviceName?: string; staffId?: string; staffName?: string; rescheduleId?: string; q?: string;
  }>();
  const reschedule = p.rescheduleId ? Number(p.rescheduleId) : null;
  const clinics = useClinics('patient');
  // Филиал — из единого переключателя в шапке (или из перехода).
  const branchId = p.branchId ? Number(p.branchId) : (clinics.selected?.id ?? null);
  const clinic = clinics.list.find((c) => c.id === branchId);

  const [service, setService] = useState<(Pick<BookingService, 'id' | 'name'> & Partial<BookingService>) | null>(
    p.serviceId ? { id: Number(p.serviceId), name: p.serviceName ?? '' } : null,
  );
  const [staff, setStaff] = useState<(Pick<BookingStaff, 'id' | 'fullname'> & Partial<BookingStaff>) | null>(
    p.staffId && p.serviceId ? { id: Number(p.staffId), fullname: p.staffName ?? '' } : null,
  );
  const preferredStaff = p.staffId ? Number(p.staffId) : null;
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(!service ? 'service' : !staff ? 'staff' : 'time');
  const [search, setSearch] = useState(p.q ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ day: string; time_from: string; time_to?: string } | null>(null);
  const [idemKey] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const services = useApi<{ categories: { id: number; name: string }[]; services: BookingService[] }>(
    step === 'service' && branchId ? `/booking/services?branch_id=${branchId}` : null,
  );
  const staffQ = useApi<BookingStaff[]>(step === 'staff' && branchId && service ? `/booking/staff?branch_id=${branchId}&service_id=${service.id}` : null);
  const slots = useApi<Slots>(
    step === 'time' && branchId && service && staff
      ? `/booking/slots?branch_id=${branchId}&service_id=${service.id}&staff_id=${staff.id}${date ? `&date=${date}` : ''}`
      : null,
  );

  // Врач выбран заранее (из поиска): если он оказывает услугу — сразу к выбору времени.
  useEffect(() => {
    if (step !== 'staff' || !preferredStaff || !staffQ.data) return;
    const d = staffQ.data.find((x) => x.id === preferredStaff);
    if (d) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- автопереход при предвыбранном враче
      setStaff(d);
      setStep('time');
    }
  }, [step, preferredStaff, staffQ.data]);

  const grouped = useMemo(() => {
    const d = services.data;
    if (!d) return [];
    const term = search.trim().toLowerCase();
    return d.categories
      .map((c) => ({
        ...c,
        items: d.services.filter((s) => s.cat_id === c.id && (!term || s.name.toLowerCase().includes(term) || c.name.toLowerCase().includes(term))),
      }))
      .filter((c) => c.items.length);
  }, [services.data, search]);

  const back = () => {
    setError(null);
    if (step === 'confirm') setStep('time');
    else if (step === 'time' && !reschedule) setStep('staff');
    else if (step === 'staff') setStep('service');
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
  const stepIdx = STEPS.indexOf(step);

  if (!branchId) {
    return (
      <Screen>
        {clinics.loading ? <Loading text="Загружаем филиалы…" /> : <Empty icon="hospital" title="Филиал не выбран" text="Выберите филиал в шапке главного экрана." />}
      </Screen>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen>
        {step !== 'done' ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <Pressable onPress={back} hitSlop={10}>
                <Row gap={4}>
                  <Icon name="chevron-left" size={18} color={colors.primary} />
                  <T variant="label" color={colors.primary}>Назад</T>
                </Row>
              </Pressable>
              <T variant="small">Шаг {stepIdx + 1} из {STEPS.length}</T>
            </Row>
            <Row gap={6}>
              {STEPS.map((s, i) => (
                <View key={s} style={{ flex: 1, gap: 4 }}>
                  <View style={{ height: 5, borderRadius: 3, backgroundColor: i <= stepIdx ? colors.primary : colors.line }} />
                  <T variant="caption" color={i <= stepIdx ? colors.primary : colors.faint}>{STEP_TITLE[s].toUpperCase()}</T>
                </View>
              ))}
            </Row>
          </>
        ) : null}

        {step !== 'done' ? (
          <Card tone={colors.primarySoft} style={{ gap: 6 }}>
            {clinic ? <InfoLine icon="hospital" text={`${clinic.name} · ${clinic.legalName}`} color={colors.text} /> : null}
            {service && step !== 'service' ? <InfoLine icon="stethoscope" text={service.name} color={colors.text} /> : null}
            {staff && (step === 'time' || step === 'confirm') ? <InfoLine icon="user" text={staff.fullname} color={colors.text} /> : null}
          </Card>
        ) : null}

        {step === 'service' ? (
          <Section title="Выберите услугу">
            <Input placeholder="Поиск услуги или направления" icon="search" value={search} onChangeText={setSearch} />
            {p.staffName ? <Notice icon="stethoscope" text={`Врач: ${p.staffName}. Выберите услугу — покажем его свободное время.`} /> : null}
            {services.loading ? <Loading text="Ищем услуги со свободными окнами…" /> : null}
            {services.error ? <ErrorState message={services.error} onRetry={services.reload} /> : null}
            {services.data && !grouped.length ? <Empty title="Ничего не найдено" text="Измените запрос или позвоните в регистратуру." /> : null}
            {grouped.map((c) => (
              <View key={c.id} style={{ gap: 8 }}>
                <Row gap={8}>
                  <Icon name={categoryIcon(c.name)} size={16} color={colors.primary} />
                  <T variant="caption" color={colors.primary}>{c.name.toUpperCase()}</T>
                </Row>
                {c.items.map((s) => (
                  <Card key={s.id} onPress={() => { setService(s); setStaff(null); setStep('staff'); }}>
                    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <T variant="h3">{s.name}</T>
                        <T variant="small">{Math.round(s.duration / 60)} мин · ближайшая дата {fmtDateShort(s.first_date)}</T>
                      </View>
                      <T variant="h3" color={colors.primary}>{s.minCost !== s.maxCost ? `от ${money(s.minCost)}` : money(s.cost)}</T>
                    </Row>
                  </Card>
                ))}
              </View>
            ))}
          </Section>
        ) : null}

        {step === 'staff' ? (
          <Section title="Выберите врача">
            {staffQ.loading ? <Loading text="Ищем врачей со свободным временем…" /> : null}
            {staffQ.error ? <ErrorState message={staffQ.error} onRetry={staffQ.reload} /> : null}
            {staffQ.data && !staffQ.data.length ? <Empty title="Нет врачей со свободным временем" /> : null}
            {staffQ.data?.map((d) => (
              <Card key={d.id} onPress={() => { setStaff(d); setDate(null); setTime(null); setStep('time'); }}>
                <Row gap={12}>
                  <Avatar name={d.fullname} size={48} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="h3">{d.fullname}</T>
                    <T variant="small">{d.position}</T>
                    {d.rating ? <T variant="small" color={colors.primary}>★ {d.rating} · отзывов {d.reviews_count}</T> : null}
                  </View>
                  {d.cost ? <T variant="h3" color={colors.primary}>{money(d.cost)}</T> : <Icon name="chevron-right" size={20} color={colors.faint} />}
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
                        style={{ width: 60, paddingVertical: 10, borderRadius: radius.md, alignItems: 'center', backgroundColor: active ? colors.primary : colors.card }}
                      >
                        <T variant="small" color={active ? 'rgba(255,255,255,0.8)' : colors.muted}>{weekday(d)}</T>
                        <T variant="h2" color={active ? '#fff' : colors.text}>{dayNum(d)}</T>
                      </Pressable>
                    );
                  })}
                </ScrollChips>
                {slots.loading ? (
                  <Loading compact text="Обновляем окна…" />
                ) : !slots.data.times.length ? (
                  <Empty icon="clock" title="На этот день нет свободного времени" text="Выберите другую дату" />
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {slots.data.times.map((t) => (
                      <Pressable
                        key={t}
                        onPress={() => setTime(t)}
                        style={{ width: '22.8%', paddingVertical: 12, borderRadius: radius.pill, alignItems: 'center', backgroundColor: time === t ? colors.primary : colors.card }}
                      >
                        <T variant="h3" color={time === t ? '#fff' : colors.text}>{t}</T>
                      </Pressable>
                    ))}
                  </View>
                )}
                <Button title="Продолжить" icon="arrow-right" disabled={!time} onPress={() => setStep('confirm')} />
              </>
            ) : null}
          </Section>
        ) : null}

        {step === 'confirm' && service && staff && time ? (
          <Section title={reschedule ? 'Подтвердите перенос' : 'Подтвердите запись'}>
            <Card style={{ gap: 12 }}>
              <InfoLine icon="calendar" text={`${fmtDate(date ?? slots.data?.date ?? '')}, ${time}`} color={colors.text} />
              <InfoLine icon="stethoscope" text={service.name} color={colors.text} />
              <InfoLine icon="user" text={staff.fullname} color={colors.text} />
              {clinic ? <InfoLine icon="hospital" text={clinic.name} color={colors.text} /> : null}
              {staff.cost || service.cost ? <InfoLine icon="wallet" text={`Стоимость: ${money(staff.cost ?? service.cost ?? 0)}`} color={colors.text} /> : null}
            </Card>
            <Notice text="Запись сохранится в MyDoc. Подтверждение и напоминания придут в WhatsApp, а после записи откроется чат с врачом." />
            {error ? <Notice tone="warning" icon="alert" text={error} /> : null}
            <Button title={reschedule ? 'Перенести' : 'Записаться'} onPress={submit} loading={busy} icon="check" />
          </Section>
        ) : null}

        {step === 'done' && result ? (
          <View style={{ gap: 14 }}>
            <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 26 }}>
              <IconBubble name="calendar-check" size={76} bg={colors.successSoft} color={colors.success} />
              <T variant="h1">{reschedule ? 'Запись перенесена' : 'Вы записаны!'}</T>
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
                    <InfoLine key={i} icon="circle-check" text={i} color={colors.text} />
                  ))}
                </Card>
              ))}
            </Section>
            <Button title="Написать врачу" icon="chat" variant="secondary" onPress={() => router.replace('/chats')} />
            <Button title="Мои записи" icon="calendar" onPress={() => router.replace('/patient/appointments')} />
            <Button title="На главную" variant="ghost" onPress={() => router.replace('/patient')} />
          </View>
        ) : null}
      </Screen>
    </>
  );
}
