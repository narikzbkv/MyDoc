import { Redirect, Tabs } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { Ionicons, type IconName } from '@/ui/components';
import { colors } from '@/ui/theme';

const icon = (name: IconName) =>
  function TabIcon({ color, size }: { color?: unknown; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };

export default function PatientTabs() {
  const { ready, user, role } = useAuth();
  if (ready && (!user || role !== 'patient')) return <Redirect href="/" />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700', color: colors.navy },
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: '#9AA3B8',
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Главная', headerShown: false, tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="appointments" options={{ title: 'Записи', tabBarIcon: icon('calendar-outline') }} />
      <Tabs.Screen name="records" options={{ title: 'Медкарта', tabBarIcon: icon('document-text-outline') }} />
      <Tabs.Screen name="finance" options={{ title: 'Финансы', tabBarIcon: icon('wallet-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль', tabBarIcon: icon('person-circle-outline') }} />
    </Tabs>
  );
}
