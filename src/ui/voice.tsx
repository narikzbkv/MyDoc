import { type RecordingOptions, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { apiUpload } from '@/lib/api';
import { getLang, tr } from '@/lib/i18n';

import { Icon } from './icons';
import { colors } from './theme';

export type VoiceState = 'idle' | 'rec' | 'busy';

/** Моно 48 кбит/с: для речи достаточно, а исследование на 30–40 минут укладывается в лимит 25 МБ. */
const SPEECH: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 48_000,
  web: { mimeType: 'audio/webm', bitsPerSecond: 48_000 },
};

/** Диктовка: запись с микрофона → распознавание на сервере → текст. Аудио нигде не хранится. */
export function useDictation(onText: (text: string) => void) {
  const recorder = useAudioRecorder(SPEECH);
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError(tr('Разрешите доступ к микрофону в настройках телефона'));
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setState('rec');
    } catch {
      setError(tr('Не удалось включить микрофон'));
      setState('idle');
    }
  };

  const stop = async () => {
    setState('busy');
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      const uri = recorder.uri;
      if (!uri) throw new Error(tr('Запись пустая'));
      const form = new FormData();
      if (Platform.OS === 'web') {
        const blob = await (await fetch(uri)).blob();
        form.append('file', blob, blob.type.includes('webm') ? 'voice.webm' : 'voice.m4a');
      } else {
        // React Native отправляет файл по uri
        form.append('file', { uri, name: 'voice.m4a', type: 'audio/m4a' } as unknown as Blob);
      }
      form.append('lang', getLang());
      const r = await apiUpload<{ text: string }>('/ai/transcribe', form);
      onText(r.text);
    } catch (e) {
      setError((e as Error).message || tr('Речь не распознана — попробуйте ещё раз'));
    } finally {
      setState('idle');
    }
  };

  return { state, error, start, stop, toggle: () => (state === 'rec' ? stop() : state === 'idle' ? start() : undefined) };
}

/** Круглая кнопка микрофона с пульсацией во время записи. */
export function MicButton({ state, onPress, size = 40, light }: { state: VoiceState; onPress: () => void; size?: number; light?: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0));
  const loop = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    if (state === 'rec') {
      loop.current = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      ]));
      loop.current.start();
    } else {
      loop.current?.stop();
      pulse.setValue(0);
    }
  }, [state, pulse]);

  const rec = state === 'rec';
  const bg = rec ? colors.danger : light ? colors.primarySoft : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={state === 'busy'}
      hitSlop={6}
      accessibilityLabel={rec ? tr('Остановить запись') : tr('Голосовой ввод')}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      {rec ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: size / 2, backgroundColor: colors.danger, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.05] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }] },
          ]}
        />
      ) : null}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        {state === 'busy' ? (
          <ActivityIndicator size="small" color={light ? colors.primary : '#fff'} />
        ) : (
          <Icon name={rec ? 'stop' : 'mic'} size={size * 0.5} color={light && !rec ? colors.primary : '#fff'} />
        )}
      </View>
    </Pressable>
  );
}
