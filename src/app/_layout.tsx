import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { TenorSans_400Regular } from '@expo-google-fonts/tenor-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { AuthProvider, useAuth } from '@/lib/auth';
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
          headerBackTitle: 'Назад',
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="pin-setup" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="patient" options={{ headerShown: false }} />
        <Stack.Screen name="doctor" options={{ headerShown: false }} />
        <Stack.Screen name="book" options={{ title: 'Запись на приём' }} />
        <Stack.Screen name="appointment/[id]" options={{ title: 'Запись' }} />
        <Stack.Screen name="protocol/[id]" options={{ title: 'Заключение' }} />
        <Stack.Screen name="doctor-patient/[id]" options={{ title: 'Карточка пациента' }} />
        <Stack.Screen name="protocol-new" options={{ title: 'Протокол' }} />
        <Stack.Screen name="chats" options={{ title: 'Мои чаты' }} />
        <Stack.Screen name="chat/[id]" options={{ title: 'Чат' }} />
        <Stack.Screen name="notifications" options={{ title: 'Уведомления' }} />
        <Stack.Screen name="search" options={{ headerShown: false, animation: 'fade' }} />
      </Stack>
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
    <AuthProvider>
      <StatusBar style="dark" />
      <WithLock fontsReady={loaded || Boolean(error)} />
    </AuthProvider>
  );
}
