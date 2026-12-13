import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { useLock } from '@/lib/lock';
import { Button, Icon, IconBubble, T } from '@/ui/components';
import { PinPad } from '@/ui/pin';
import { colors, fonts } from '@/ui/theme';
import { tr } from '@/lib/i18n';

/** Создание кода быстрого входа и подключение Face ID / отпечатка (после первого входа). */
export default function PinSetup() {
  const lock = useLock();
  const { role } = useAuth();
  const { change } = useLocalSearchParams<{ change?: string }>();
  const [step, setStep] = useState<'create' | 'repeat' | 'bio'>('create');
  const [first, setFirst] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = () => (change ? router.back() : router.replace(role === 'doctor' ? '/doctor' : '/patient'));

  if (step === 'bio') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 28, justifyContent: 'center', gap: 18 }}>
        <View style={{ alignItems: 'center', gap: 14 }}>
          <IconBubble name="face-id" size={96} bg={colors.primarySoft} color={colors.primary} />
          <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink, textAlign: 'center' }}>{tr('Вход по {0}', tr(lock.bioLabel))}</Text>
          <T style={{ textAlign: 'center' }} color={colors.muted}>
            Открывайте MyDoc взглядом или касанием — без ввода кода. Код останется запасным способом.
          </T>
        </View>
        <Button
          title={`Включить ${lock.bioLabel}`}
          icon="face-id"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await lock.setBioEnabled(true);
            setBusy(false);
            finish();
          }}
        />
        <Button title="Не сейчас" variant="ghost" onPress={finish} />
      </SafeAreaView>
    );
  }

  return (
    <PinPad
      title={step === 'create' ? 'Придумайте код\nдля входа' : 'Повторите код\nещё раз'}
      subtitle={step === 'create' ? '4 цифры — для быстрого входа при каждом открытии приложения' : undefined}
      error={error}
      topLeft={
        step === 'repeat' || change ? (
          <Pressable onPress={() => { if (step === 'repeat') { setStep('create'); setError(null); } else router.back(); }} hitSlop={12}>
            <Icon name="arrow-left" size={26} color={colors.ink} />
          </Pressable>
        ) : null
      }
      topRight={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primarySoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }}>
          <Icon name="shield" size={16} color={colors.primary} />
          <T variant="label" color={colors.primary}>Защита данных</T>
        </View>
      }
      onComplete={async (pin) => {
        if (step === 'create') {
          if (/^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123'].includes(pin)) {
            setError('Слишком простой код — выберите другой');
            return;
          }
          setFirst(pin);
          setError(null);
          setStep('repeat');
          return;
        }
        if (pin !== first) {
          setError('Коды не совпадают. Попробуйте ещё раз');
          return;
        }
        await lock.setPin(pin);
        if (lock.bioAvailable && !lock.bioEnabled) setStep('bio');
        else finish();
      }}
    />
  );
}
