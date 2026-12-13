import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi, useAuth } from '@/lib/auth';
import { fmtPhone } from '@/lib/format';
import { useLock } from '@/lib/lock';
import { Button, Card, Chip, ErrorState, Icon, IconBubble, Input, Loading, Notice, Row, Screen, Section, Sheet, T, Toggle, type IconName } from '@/ui/components';
import { Avatar } from '@/ui/domain';
import { AppHeader } from '@/ui/header';
import { LangSwitch } from '@/ui/lang-switch';
import { RoleSwitch } from '@/ui/role-switch';
import { colors, radius } from '@/ui/theme';
import { tr } from '@/lib/i18n';

interface Settings {
  email: string; address: string; emergencyName: string; emergencyPhone: string; allergies: string; notifyApp: boolean; remindHours: number;
}
interface ProfileData {
  main: { id: number; fio: string; dob: string; age: number | null; sex: string; phone: string; iin: string; clinic: string; whatsapp: boolean };
  family: { id: number; fio: string; dob: string; age: number | null; iin: string }[];
  settings: Settings;
}

function Field({ icon, label, value, locked, onPress }: { icon: IconName; label: string; value: string; locked?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={st.field}>
      <IconBubble name={icon} size={38} bg={locked ? colors.bgDeep : colors.primarySoft} color={locked ? colors.muted : colors.primary} />
      <View style={{ flex: 1 }}>
        <T variant="small">{label}</T>
        <T color={value ? colors.text : colors.faint} numberOfLines={2}>{value || 'Не указано'}</T>
      </View>
      {locked ? <Icon name="lock" size={16} color={colors.faint} /> : onPress ? <Icon name="pen" size={17} color={colors.primary} /> : null}
    </Pressable>
  );
}

export default function Profile() {
  const { logout } = useAuth();
  const lock = useLock();
  const q = useApi<ProfileData>('/patient/profile');
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<Settings | null>(null);

  const d = q.data;
  const settings = saved ?? d?.settings;

  const save = async (patch: Partial<Settings>, close = true) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<Settings>('/patient/profile', { method: 'PATCH', body: patch });
      setSaved(r);
      if (close) setEdit(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openEdit = () => {
    if (settings) setForm({ ...settings });
    setErr(null);
    setEdit(true);
  };

  return (
    <Screen edges={['top']} tabs header={<AppHeader role="patient" title="ПРОФИЛЬ" />} refreshing={q.refreshing} onRefresh={q.refresh}>
      {q.loading && !d ? <Loading text="Загружаем профиль…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {d && settings ? (
        <>
          <View style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
            <LinearGradient colors={['#1C47CF', '#2F7BEA', '#4DBDF3']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 20, gap: 16 }}>
              <Row gap={14}>
                <Avatar name={d.main.fio} size={64} light />
                <View style={{ flex: 1 }}>
                  <T variant="h2" color="#fff">{d.main.fio}</T>
                  <T variant="small" color="rgba(255,255,255,0.85)">{fmtPhone(d.main.phone)}</T>
                </View>
              </Row>
              <Row gap={8}>
                {[
                  { k: 'Возраст', v: d.main.age != null ? `${d.main.age} лет` : '—' },
                  { k: 'Пол', v: d.main.sex },
                  { k: 'Карта в', v: d.main.clinic },
                ].map((x) => (
                  <View key={x.k} style={st.chip}>
                    <T variant="caption" color="rgba(255,255,255,0.7)">{tr(x.k).toUpperCase()}</T>
                    <T variant="label" color="#fff" numberOfLines={1}>{x.v}</T>
                  </View>
                ))}
              </Row>
            </LinearGradient>
          </View>

          <Section title="Личные данные">
            <Card style={{ gap: 4 }}>
              <Field icon="user" label="ФИО" value={d.main.fio} locked />
              <Field icon="calendar" label="Дата рождения" value={d.main.dob} locked />
              <Field icon="shield" label="ИИН" value={d.main.iin} locked />
              <Field icon="phone" label="Телефон (WhatsApp)" value={fmtPhone(d.main.phone)} locked />
              <Row gap={8} style={{ paddingTop: 6 }}>
                <Icon name="info" size={15} color={colors.faint} />
                <T variant="small" style={{ flex: 1 }}>Идентификаторы карты МИС меняются только в регистратуре клиники.</T>
              </Row>
            </Card>
          </Section>

          <Section title="Контакты и здоровье" action={<Button title="Изменить" icon="pen" variant="secondary" small onPress={openEdit} />}>
            <Card style={{ gap: 4 }}>
              <Field icon="mail" label="E-mail для документов" value={settings.email} onPress={openEdit} />
              <Field icon="pin" label="Адрес" value={settings.address} onPress={openEdit} />
              <Field icon="phone" label="Контакт на экстренный случай" value={[settings.emergencyName, settings.emergencyPhone].filter(Boolean).join(' · ')} onPress={openEdit} />
              <Field icon="alert" label="Аллергии и противопоказания" value={settings.allergies} onPress={openEdit} />
            </Card>
          </Section>

          {d.family.length ? (
            <Section title="Семья на этом номере">
              <Card style={{ gap: 10 }}>
                <T variant="small">Карточки, привязанные к вашему номеру WhatsApp. Их записи и документы видны в приложении.</T>
                {d.family.map((p) => (
                  <Row key={p.id} gap={12}>
                    <Avatar name={p.fio} size={40} />
                    <View style={{ flex: 1 }}>
                      <T variant="h3">{p.fio}</T>
                      <T variant="small">{p.dob}{p.age != null ? ` · ${p.age} лет` : ''} · ИИН {p.iin}</T>
                    </View>
                  </Row>
                ))}
              </Card>
            </Section>
          ) : null}

          <Section title="Уведомления">
            <Card style={{ gap: 6 }}>
              <Toggle icon="bell-ring" label="Уведомления в приложении" hint="Записи, заключения, сообщения врачей" value={settings.notifyApp} onChange={(v) => save({ notifyApp: v }, false)} />
              <Toggle icon="chat" label="WhatsApp от клиники" hint={d.main.whatsapp ? 'Включены в MyDoc (Green API)' : 'Выключены — включаются в регистратуре'} value={d.main.whatsapp} onChange={() => undefined} />
              <T variant="label" style={{ marginTop: 6 }}>Напоминать о приёме за</T>
              <Row>
                {[2, 24, 48].map((h) => (
                  <Chip key={h} label={h === 2 ? '2 часа' : h === 24 ? '1 день' : '2 дня'} active={settings.remindHours === h} onPress={() => save({ remindHours: h }, false)} />
                ))}
              </Row>
            </Card>
          </Section>

          <Section title="Язык приложения">
            <Card>
              <LangSwitch />
            </Card>
          </Section>

          <Section title="Безопасность">
            <Card style={{ gap: 6 }}>
              <Toggle
                icon="face-id"
                label={`Вход по ${lock.bioLabel}`}
                hint={lock.bioAvailable ? 'Вместо ввода кода при открытии' : 'Недоступно на этом устройстве'}
                value={lock.bioEnabled}
                onChange={(v) => void lock.setBioEnabled(v)}
              />
              <Pressable onPress={() => router.push({ pathname: '/pin-setup', params: { change: '1' } })} style={st.row}>
                <IconBubble name="key" size={38} />
                <T variant="label" color={colors.text} style={{ flex: 1 }}>Сменить код входа</T>
                <Icon name="chevron-right" size={18} color={colors.faint} />
              </Pressable>
            </Card>
          </Section>

          {err && !edit ? <Notice tone="warning" icon="alert" text={err} /> : null}
          <RoleSwitch />
          <Button
            title="Выйти из аккаунта"
            variant="danger"
            icon="logout"
            onPress={async () => {
              await lock.clear();
              await logout();
            }}
          />
        </>
      ) : null}

      <Sheet visible={edit} onClose={() => setEdit(false)} title="Изменить данные">
        {form ? (
          <View style={{ gap: 12 }}>
            <Input label="E-mail" icon="mail" value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} keyboardType="email-address" autoCapitalize="none" placeholder="name@mail.kz" />
            <Input label="Адрес" icon="pin" value={form.address} onChangeText={(v) => setForm({ ...form, address: v })} placeholder="Город, улица, дом" />
            <Row gap={10}>
              <View style={{ flex: 1 }}>
                <Input label="Экстренный контакт" value={form.emergencyName} onChangeText={(v) => setForm({ ...form, emergencyName: v })} placeholder="Имя" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Телефон" value={form.emergencyPhone} onChangeText={(v) => setForm({ ...form, emergencyPhone: v })} keyboardType="phone-pad" placeholder="+7…" />
              </View>
            </Row>
            <Input label="Аллергии и противопоказания" value={form.allergies} onChangeText={(v) => setForm({ ...form, allergies: v })} multiline placeholder="Например: пенициллин" />
            {err ? <Notice tone="warning" icon="alert" text={err} /> : null}
            <Button title="Сохранить" icon="check" loading={busy} onPress={() => save(form)} />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const st = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  chip: { flex: 1, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 14, padding: 10, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
