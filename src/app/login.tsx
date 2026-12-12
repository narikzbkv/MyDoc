import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { phoneInput, phoneMask } from '@/lib/format';
import type { LoginResult, Role } from '@/lib/types';
import { Button, Card, Input, Ionicons, Notice, Row, T } from '@/ui/components';
import { colors, radius } from '@/ui/theme';

export default function Login() {
  const params = useLocalSearchParams<{ role?: Role; add?: string }>();
  const { applyLogin } = useAuth();
  const [role, setRole] = useState<Role>(params.role === 'doctor' ? 'doctor' : 'patient');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [doctorMode, setDoctorMode] = useState<'code' | 'password'>('code');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneOk = phone.length === 10;
  const fullPhone = `7${phone}`;

  const done = async (r: LoginResult, as: Role) => {
    await applyLogin(r, as);
    router.replace(as === 'doctor' ? '/doctor' : '/patient');
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loginPatient = () =>
    run(async () => {
      const r = await api<LoginResult>('/auth/patient/login', { method: 'POST', body: { phone: fullPhone, password } });
      await done(r, 'patient');
    });

  const requestCode = () =>
    run(async () => {
      const r = await api<{ demoCode?: string }>('/auth/doctor/code', { method: 'POST', body: { phone: fullPhone } });
      setCodeSent(true);
      setDemoCode(r.demoCode ?? null);
    });

  const loginDoctor = () =>
    run(async () => {
      const body = doctorMode === 'code' ? { phone: fullPhone, code } : { phone: fullPhone, password };
      const r = await api<LoginResult>('/auth/doctor/login', { method: 'POST', body });
      await done(r, 'doctor');
    });

  const switchRole = (r: Role) => {
    setRole(r);
    setError(null);
    setCodeSent(false);
    setDemoCode(null);
    setCode('');
    setPassword('');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={{ padding: 24, paddingTop: 36, gap: 8 }}>
            <Row gap={10}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.rose, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="medical" size={24} color={colors.navy} />
              </View>
              <T variant="h1" color="#fff">MyDoc</T>
            </Row>
            <T color="#C9D2E6">Единое приложение для пациентов и врачей всех клиник MyDoc</T>
          </View>

          <View style={{ flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, gap: 16 }}>
            {params.add ? <Notice text="Подтвердите вторую роль — после входа можно переключаться между кабинетами." /> : null}
            <View style={{ flexDirection: 'row', backgroundColor: '#E6EAF2', borderRadius: radius.md, padding: 4 }}>
              {(['patient', 'doctor'] as Role[]).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => switchRole(r)}
                  style={{ flex: 1, paddingVertical: 11, borderRadius: radius.sm, alignItems: 'center', backgroundColor: role === r ? '#fff' : 'transparent' }}
                >
                  <T variant="h3" color={role === r ? colors.navy : colors.muted}>{r === 'patient' ? 'Пациент' : 'Врач'}</T>
                </Pressable>
              ))}
            </View>

            <Card style={{ gap: 14 }}>
              <View style={{ gap: 6 }}>
                <T variant="label">Номер телефона (WhatsApp)</T>
                <Row gap={0}>
                  <View style={{ height: 50, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderRightWidth: 0, borderColor: colors.border, borderTopLeftRadius: radius.md, borderBottomLeftRadius: radius.md, backgroundColor: '#F7F8FB' }}>
                    <T variant="h3">🇰🇿 +7</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      value={phoneMask(phone)}
                      onChangeText={(v) => setPhone(phoneInput(v))}
                      keyboardType="phone-pad"
                      placeholder="777 123 45 67"
                      autoComplete="tel"
                      editable={!codeSent}
                      style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }}
                    />
                  </View>
                </Row>
              </View>

              {role === 'patient' ? (
                <>
                  <Input
                    label="Пароль"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    placeholder="Пароль из WhatsApp"
                    autoCapitalize="none"
                    onSubmitEditing={phoneOk && password ? loginPatient : undefined}
                  />
                  <T variant="small">Пароль приходит в WhatsApp после первой записи в клинику, подключённую к MyDoc.</T>
                  <Button title="Войти" onPress={loginPatient} loading={busy} disabled={!phoneOk || !password} />
                </>
              ) : (
                <>
                  <Row>
                    <Pressable onPress={() => setDoctorMode('code')}>
                      <T variant="h3" color={doctorMode === 'code' ? colors.primary : colors.muted}>Код в WhatsApp</T>
                    </Pressable>
                    <T color={colors.muted}>·</T>
                    <Pressable onPress={() => setDoctorMode('password')}>
                      <T variant="h3" color={doctorMode === 'password' ? colors.primary : colors.muted}>Пароль</T>
                    </Pressable>
                  </Row>
                  {doctorMode === 'password' ? (
                    <>
                      <Input label="Пароль" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="Пароль от управляющего" />
                      <Button title="Войти" onPress={loginDoctor} loading={busy} disabled={!phoneOk || !password} />
                    </>
                  ) : !codeSent ? (
                    <Button title="Получить код" icon="logo-whatsapp" onPress={requestCode} loading={busy} disabled={!phoneOk} />
                  ) : (
                    <>
                      {demoCode ? (
                        <Notice tone="warning" icon="flask-outline" text={`Демо-режим: в API MyDoc нет метода отправки WhatsApp. Ваш код: ${demoCode}`} />
                      ) : (
                        <Notice text="Код отправлен в WhatsApp" />
                      )}
                      <Input label="Код из сообщения" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="••••••" />
                      <Button title="Войти" onPress={loginDoctor} loading={busy} disabled={code.length !== 6} />
                      <Button title="Изменить номер" variant="ghost" onPress={() => { setCodeSent(false); setCode(''); setDemoCode(null); }} />
                    </>
                  )}
                </>
              )}
              {error ? <Notice tone="warning" icon="alert-circle-outline" text={error} /> : null}
            </Card>
            <T variant="small" style={{ textAlign: 'center' }}>Данные передаются по защищённому каналу. Медицинская информация доступна только вам и вашим врачам.</T>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
