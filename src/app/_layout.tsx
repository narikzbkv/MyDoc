import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { TenorSans_400Regular } from '@expo-google-fonts/tenor-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { AuthProvider, useAuth } from '@/lib/auth';
import { PushBridge } from '@/lib/push';
import { LangProvider, tr } from '@/lib/i18n';
import { LockProvider, useLock } from '@/lib/lock';
import { BootScreen } from '@/ui/components';
import { LockScreen } from '@/ui/pin';
import { colors, fonts } from '@/ui/theme';

function Navigator({ fontsReady }: { fontsReady: boolean }) {
  const { ready } = useAuth();
  const lock = useLock();
  if (!fontsReady || !ready || !lock.ready) return <BootScreen />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTintColor: colors.primary,
          headerTitleStyle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
          headerBackTitle: tr('Назад'),
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="pin-setup" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="patient" options={{ headerShown: false }} />
        <Stack.Screen name="doctor" options={{ headerShown: false }} />
        <Stack.Screen name="book" options={{ title: tr('Запись на приём') }} />
        <Stack.Screen name="appointment/[id]" options={{ title: tr('Запись') }} />
        <Stack.Screen name="protocol/[id]" options={{ title: tr('Заключение') }} />
        <Stack.Screen name="doctor-patient/[id]" options={{ title: tr('Карточка пациента') }} />
        <Stack.Screen name="protocol-new" options={{ title: tr('Протокол') }} />
        <Stack.Screen name="chats" options={{ title: tr('Мои чаты') }} />
        <Stack.Screen name="chat/[id]" options={{ title: tr('Чат') }} />
        <Stack.Screen name="assistant" options={{ title: tr('AI-ассистент') }} />
        <Stack.Screen name="notifications" options={{ title: tr('Уведомления') }} />
        <Stack.Screen name="search" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="register" options={{ title: tr('Новый пациент') }} />
        <Stack.Screen name="questionnaire" options={{ title: tr('Анкета перед приёмом') }} />
      </Stack>
      <PushBridge />
      {lock.locked ? <LockScreen /> : null}
    </View>
  );
}

function WithLock({ fontsReady }: { fontsReady: boolean }) {
  const { user } = useAuth();
  return (
    <LockProvider active={Boolean(user)}>
      <Navigator fontsReady={fontsReady} />
    </LockProvider>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    TenorSans_400Regular,
  });
  return (
    <LangProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <WithLock fontsReady={loaded || Boolean(error)} />
      </AuthProvider>
    </LangProvider>
  );
}
