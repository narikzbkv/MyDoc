import { type RecordingOptions, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { api, ApiError, apiUpload } from '@/lib/api';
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

/** Ждёт результат фонового распознавания. Краткая потеря связи не страшна: запись уже на сервере. */
async function waitForText(job: string): Promise<{ text: string; alt: string | null }> {
  for (let offline = 0; ; ) {
    await new Promise((r) => setTimeout(r, 2500));
    try {
      const r = await api<{ done: boolean; text: string; alt: string | null }>(`/ai/transcribe?job=${encodeURIComponent(job)}`);
      if (r.done) return r;
      offline = 0;
    } catch (e) {
      // status 0 — нет сети; ждём до двух минут, остальные ошибки показываем сразу.
      if (!(e instanceof ApiError) || e.status !== 0 || ++offline > 48) throw e;
    }
  }
}

/**
 * Диктовка: запись с микрофона → распознавание на сервере → текст. На сервере аудио не хранится.
 * verify — распознать дважды: onText получит второй вариант (alt) для сверки чисел.
 */
export function useDictation(onText: (text: string, alt: string | null) => void, verify = false) {
  const recorder = useAudioRecorder(SPEECH);
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  // Запись, которую не удалось распознать: её можно отправить ещё раз, не диктуя заново.
  const [failed, setFailed] = useState<{ uri: string; verify: boolean } | null>(null);

  const start = async () => {
    setError(null);
    setFailed(null);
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
      await send(uri, verify);
    } catch (e) {
      setError((e as Error).message || tr('Речь не распознана — попробуйте ещё раз'));
      setState('idle');
    }
  };

  const send = async (uri: string, twice: boolean) => {
    setState('busy');
    setError(null);
    setFailed(null);
    try {
      const form = new FormData();
      if (Platform.OS === 'web') {
        const blob = await (await fetch(uri)).blob();
        form.append('file', blob, blob.type.includes('webm') ? 'voice.webm' : 'voice.m4a');
      } else {
        // React Native отправляет файл по uri
        form.append('file', { uri, name: 'voice.m4a', type: 'audio/m4a' } as unknown as Blob);
      }
      form.append('lang', getLang());
      form.append('background', '1');
      if (twice) form.append('verify', '1');
      const { job } = await apiUpload<{ job: string }>('/ai/transcribe', form);
      const r = await waitForText(job);
      onText(r.text, r.alt);
    } catch (e) {
      setFailed({ uri, verify: twice });
      setError((e as Error).message || tr('Речь не распознана — попробуйте ещё раз'));
    } finally {
      setState('idle');
    }
  };

  return { state, error, start, stop, retry: failed && state === 'idle' ? () => void send(failed.uri, failed.verify) : null, toggle: () => (state === 'rec' ? stop() : state === 'idle' ? start() : undefined) };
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
