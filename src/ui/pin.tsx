import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { useLock } from '@/lib/lock';

import { Icon, T } from './components';
import { colors, fonts } from './theme';
import { tr } from '@/lib/i18n';

const KEYS: [string, string][] = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
];

/** Экран ввода 4-значного кода (как на системном экране блокировки). */
export function PinPad({
  title,
  subtitle,
  error,
  onComplete,
  bioLabel,
  onBio,
  topLeft,
  topRight,
}: {
  title: string;
  subtitle?: string;
  error?: string | null;
  onComplete: (pin: string) => void | Promise<void>;
  bioLabel?: string;
  onBio?: () => void;
  topLeft?: React.ReactNode;
  topRight?: React.ReactNode;
}) {
  const [pin, setPin] = useState('');
  const [shake] = useState(() => new Animated.Value(0));
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!error) return;
    Animated.sequence(
      [10, -10, 8, -8, 4, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 50, useNativeDriver: true })),
    ).start();
  }, [error, shake]);

  const press = (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      setTimeout(() => {
        void onComplete(next);
        setPin('');
      }, 120);
    }
  };

  return (
    <View style={[st.wrap, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={st.top}>
        <View>{topLeft}</View>
        <View>{topRight}</View>
      </View>
      <View style={st.head}>
        <View style={st.logo}>
          <Icon name="heart-pulse" size={28} color="#fff" stroke={2} />
        </View>
        <Text style={st.title}>{tr(title)}</Text>
        {subtitle ? <T variant="small" style={{ textAlign: 'center' }}>{subtitle}</T> : null}
      </View>
      <Animated.View style={[st.dots, { transform: [{ translateX: shake }] }]}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[st.dot, i < pin.length && st.dotOn, error && pin.length === 0 ? { borderColor: colors.danger } : null]} />
        ))}
      </Animated.View>
      <View style={{ minHeight: 22 }}>{error ? <T variant="small" color={colors.danger} style={{ textAlign: 'center' }}>{error}</T> : null}</View>
      <View style={st.pad}>
        {KEYS.map(([d, l]) => (
          <Key key={d} onPress={() => press(d)}>
            <Text style={st.digit}>{d}</Text>
            <Text style={st.letters}>{l}</Text>
          </Key>
        ))}
        <Key onPress={onBio} disabled={!onBio}>
          {onBio ? <Icon name="face-id" size={34} color={colors.primary} stroke={1.6} /> : null}
          {onBio && bioLabel ? <Text style={[st.letters, { color: colors.primary }]}>{tr(bioLabel)}</Text> : null}
        </Key>
        <Key onPress={() => press('0')}>
          <Text style={st.digit}>0</Text>
        </Key>
        <Key onPress={() => setPin((p) => p.slice(0, -1))} disabled={!pin}>
          <Icon name="backspace" size={30} color={pin ? colors.primaryDark : colors.line} stroke={1.6} />
        </Key>
      </View>
    </View>
  );
}

function Key({ children, onPress, disabled }: { children?: React.ReactNode; onPress?: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [st.key, pressed && !disabled && { backgroundColor: colors.primarySoft }]}
      accessibilityRole="button"
    >
      {children}
    </Pressable>
  );
}

/** Оверлей блокировки при открытии приложения. */
export function LockScreen() {
  const lock = useLock();
  const { logout, user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  useEffect(() => {
    if (lock.bioEnabled && lock.bioAvailable && !tried.current) {
      tried.current = true;
      void lock.unlockWithBio();
    }
  }, [lock]);

  const name = (user?.patientName ?? user?.doctorName ?? '').split(' ')[1] || (user?.patientName ?? user?.doctorName ?? '').split(' ')[0];

  return (
    <View style={StyleSheet.absoluteFill}>
      <PinPad
        title={name ? `${name}, введите код` : 'Введите код'}
        subtitle="Код для быстрого входа в MyDoc"
        error={error}
        bioLabel={lock.bioLabel}
        onBio={lock.bioEnabled && lock.bioAvailable ? () => void lock.unlockWithBio() : undefined}
        topRight={
          <Pressable
            onPress={async () => {
              await lock.clear();
              await logout();
            }}
            style={st.pill}
          >
            <Icon name="key" size={16} color="#fff" />
            <Text style={st.pillText}>{tr('Забыли код?')}</Text>
          </Pressable>
        }
        onComplete={async (pin) => {
          const ok = await lock.verifyPin(pin);
          if (ok) return setError(null);
          const left = lock.attemptsLeft - 1;
          if (left <= 0) {
            await lock.clear();
            await logout();
            return;
          }
          setError(`Неверный код. Осталось попыток: ${left}`);
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 28, alignItems: 'center' },
  top: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 40 },
  head: { alignItems: 'center', gap: 10, marginTop: 16 },
  logo: { width: 58, height: 58, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.display, fontSize: 26, color: colors.ink, textAlign: 'center', lineHeight: 32 },
  dots: { flexDirection: 'row', gap: 22, marginTop: 34, marginBottom: 8 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.primary },
  dotOn: { backgroundColor: colors.primary },
  pad: { flexDirection: 'row', flexWrap: 'wrap', width: 300, marginTop: 'auto', rowGap: 10 },
  key: { width: 100, height: 82, alignItems: 'center', justifyContent: 'center', borderRadius: 41 },
  digit: { fontFamily: fonts.display, fontSize: 36, color: colors.ink, lineHeight: 42 },
  letters: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 2, color: colors.muted },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  pillText: { fontFamily: fonts.semibold, color: '#fff', fontSize: 14 },
});
