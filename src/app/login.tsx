import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { phoneInput, phoneMask } from '@/lib/format';
import type { LoginResult, Role } from '@/lib/types';
import { Button, Card, Icon, Input, Notice, Row, Segmented, T } from '@/ui/components';
import { LangSwitch } from '@/ui/lang-switch';
import { colors, fonts, gradients, radius } from '@/ui/theme';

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
    router.replace(params.add ? (as === 'doctor' ? '/doctor' : '/patient') : '/');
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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 330 }} />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            <View style={{ paddingHorizontal: 24, paddingTop: 12, alignItems: 'flex-end' }}>
              <LangSwitch light align="flex-end" />
            </View>
            <View style={{ padding: 24, paddingTop: 12, gap: 10 }}>
              <Row gap={12}>
                <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="heart-pulse" size={28} color="#fff" stroke={2} />
                </View>
                <Text style={{ fontFamily: fonts.display, fontSize: 38, color: '#fff' }}>MyDoc</Text>
              </Row>
              <T color="rgba(255,255,255,0.9)">Единое приложение для пациентов и врачей всех клиник MyDoc</T>
            </View>

            <View style={{ flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 20, gap: 16, marginTop: 10 }}>
              {params.add ? <Notice text="Подтвердите вторую роль — после входа можно переключаться между кабинетами." /> : null}
              <Segmented
                value={role}
                onChange={(r) => switchRole(r)}
                options={[
                  { key: 'patient', label: 'Я пациент' },
                  { key: 'doctor', label: 'Я врач' },
                ]}
              />

              <Card style={{ gap: 14 }}>
                <T variant="h2">{role === 'patient' ? 'Вход для пациента' : 'Вход для врача'}</T>
                <View style={{ gap: 6 }}>
                  <T variant="label">Номер телефона (WhatsApp)</T>
                  <Row gap={0}>
                    <View style={{ height: 52, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderRightWidth: 0, borderColor: colors.line, borderTopLeftRadius: radius.md, borderBottomLeftRadius: radius.md, backgroundColor: colors.primarySoft }}>
                      <T variant="h3" color={colors.primary}>+7</T>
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
                      icon="lock"
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry
                      placeholder="Пароль из WhatsApp"
                      autoCapitalize="none"
                      onSubmitEditing={phoneOk && password ? loginPatient : undefined}
                    />
                    <T variant="small">Пароль приходит в WhatsApp после первой записи и указан в листе осмотра. Забыли пароль — запросите его у чат-бота клиники в WhatsApp.</T>
                    <Button title="Войти" icon="arrow-right" onPress={loginPatient} loading={busy} disabled={!phoneOk || !password} />
                    <Button title="Я впервые — зарегистрироваться" icon="user-plus" variant="secondary" onPress={() => router.push('/register')} />
                  </>
                ) : (
                  <>
                    <Segmented
                      value={doctorMode}
                      onChange={(m) => setDoctorMode(m)}
                      options={[
                        { key: 'code', label: 'Код в WhatsApp' },
                        { key: 'password', label: 'Пароль' },
                      ]}
                    />
                    {doctorMode === 'password' ? (
                      <>
                        <Input label="Пароль" icon="lock" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="Пароль от управляющего" />
                        <Button title="Войти" icon="arrow-right" onPress={loginDoctor} loading={busy} disabled={!phoneOk || !password} />
                      </>
                    ) : !codeSent ? (
                      <Button title="Получить код" icon="chat" onPress={requestCode} loading={busy} disabled={!phoneOk} />
                    ) : (
                      <>
                        {demoCode ? (
                          <Notice tone="warning" icon="sparkles" text={`Демо-режим: в API MyDoc нет метода отправки WhatsApp. Ваш код: ${demoCode}`} />
                        ) : (
                          <Notice text="Код отправлен в WhatsApp" />
                        )}
                        <Input label="Код из сообщения" icon="key" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="••••••" />
                        <Button title="Войти" icon="arrow-right" onPress={loginDoctor} loading={busy} disabled={code.length !== 6} />
                        <Button title="Изменить номер" variant="ghost" onPress={() => { setCodeSent(false); setCode(''); setDemoCode(null); }} />
                      </>
                    )}
                  </>
                )}
                {error ? <Notice tone="warning" icon="alert" text={error} /> : null}
              </Card>
              <Row gap={8} style={{ justifyContent: 'center', paddingHorizontal: 12 }}>
                <Icon name="shield" size={16} color={colors.muted} />
                <T variant="small" style={{ textAlign: 'center', flexShrink: 1 }}>Медицинские данные видите только вы и ваши врачи</T>
              </Row>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
