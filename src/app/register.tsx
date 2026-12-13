import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi, useAuth } from '@/lib/auth';
import { phoneInput, phoneMask } from '@/lib/format';
import type { LoginResult } from '@/lib/types';
import { Button, Card, Chip, Input, Notice, Row, Screen, Section, Segmented, T } from '@/ui/components';
import { colors } from '@/ui/theme';

const dobMask = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('.');
};

/** Регистрация нового пациента: карточка создаётся в MyDoc (POST /patients), дальше — обычная онлайн-запись. */
export default function Register() {
  const { applyLogin } = useAuth();
  const branches = useApi<{ id: number; name: string; legalName: string }[]>('/branches');
  const [phone, setPhone] = useState('');
  const [fio, setFio] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState<'1' | '0'>('0');
  const [resident, setResident] = useState<'yes' | 'no'>('yes');
  const [iin, setIin] = useState('');
  const [passport, setPassport] = useState('');
  const [branchId, setBranchId] = useState<number | null>(null);
  const [address, setAddress] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // ИИН РК: 6 цифр даты рождения + пол в 7-й цифре — подставляем автоматически.
  const onIin = (v: string) => {
    const d = v.replace(/\D/g, '').slice(0, 12);
    setIin(d);
    if (d.length >= 7 && !dob) {
      const c = Number(d[6]);
      const century = c <= 2 ? '18' : c <= 4 ? '19' : '20';
      setDob(`${d.slice(4, 6)}.${d.slice(2, 4)}.${century}${d.slice(0, 2)}`);
      setSex(c % 2 === 1 ? '1' : '0');
    }
  };

  const ok = phone.length === 10 && fio.trim().split(/\s+/).length >= 2 && dob.length === 10 && branchId && agree &&
    (resident === 'yes' ? iin.length === 12 : passport.trim().length >= 5);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<LoginResult>('/auth/patient/register', {
        method: 'POST',
        body: { phone: `7${phone}`, fio, dob, sex, resident: resident === 'yes', iin, passport, branch_id: branchId, address },
      });
      await applyLogin(r, 'patient');
      router.replace('/');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Screen>
        <Notice icon="user-plus" text="Впервые в клинике? Заполните данные — карточка появится в MyDoc, и вы сразу сможете записаться. Пароль для следующих входов придёт в WhatsApp после первой записи." />
        <Card style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <T variant="label">Номер телефона (WhatsApp)</T>
            <Input value={phoneMask(phone)} onChangeText={(v) => setPhone(phoneInput(v))} keyboardType="phone-pad" placeholder="+7 777 123 45 67" icon="phone" />
          </View>
          <Input label="ФИО полностью" value={fio} onChangeText={setFio} placeholder="Фамилия Имя Отчество" autoCapitalize="words" icon="user" />
          <Segmented
            value={resident}
            onChange={setResident}
            options={[
              { key: 'yes', label: 'Резидент РК' },
              { key: 'no', label: 'Нерезидент' },
            ]}
          />
          {resident === 'yes' ? (
            <Input label="ИИН" value={iin} onChangeText={onIin} keyboardType="number-pad" placeholder="12 цифр" icon="shield" />
          ) : (
            <Input label="Номер паспорта" value={passport} onChangeText={setPassport} autoCapitalize="characters" icon="shield" />
          )}
          <Input label="Дата рождения" value={dob} onChangeText={(v) => setDob(dobMask(v))} keyboardType="number-pad" placeholder="ДД.ММ.ГГГГ" icon="calendar" />
          <Segmented
            value={sex}
            onChange={setSex}
            options={[
              { key: '0', label: 'Женский' },
              { key: '1', label: 'Мужской' },
            ]}
          />
          <Input label="Адрес (необязательно)" value={address} onChangeText={setAddress} icon="pin" />
        </Card>
        <Section title="Клиника">
          <Row style={{ flexWrap: 'wrap' }}>
            {(branches.data ?? []).map((b) => (
              <Chip key={b.id} label={b.name} icon="hospital" active={branchId === b.id} onPress={() => setBranchId(b.id)} />
            ))}
          </Row>
        </Section>
        <Chip
          label="Согласен(на) на обработку персональных и медицинских данных"
          icon={agree ? 'circle-check' : 'lock'}
          active={agree}
          onPress={() => setAgree(!agree)}
        />
        {err ? <Notice tone="warning" icon="alert" text={err} /> : null}
        <Button title="Создать карточку" icon="user-plus" loading={busy} disabled={!ok} onPress={submit} />
        <T variant="small" color={colors.muted} style={{ textAlign: 'center' }}>Если вы уже были в клинике — войдите по паролю: повторная регистрация не нужна.</T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
