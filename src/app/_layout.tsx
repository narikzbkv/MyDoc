import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { AuthProvider } from '@/lib/auth';
import { colors } from '@/ui/theme';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTintColor: colors.navy,
          headerTitleStyle: { fontWeight: '700' },
          headerBackTitle: 'Назад',
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="patient" options={{ headerShown: false }} />
        <Stack.Screen name="doctor" options={{ headerShown: false }} />
        <Stack.Screen name="book" options={{ title: 'Запись на приём' }} />
        <Stack.Screen name="appointment/[id]" options={{ title: 'Запись' }} />
        <Stack.Screen name="protocol/[id]" options={{ title: 'Протокол' }} />
        <Stack.Screen name="doctor-patient/[id]" options={{ title: 'Карточка пациента' }} />
        <Stack.Screen name="protocol-new" options={{ title: 'Новый протокол' }} />
      </Stack>
    </AuthProvider>
  );
}
