import { Redirect, Tabs } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { FloatingTabBar } from '@/ui/tabbar';
import { colors } from '@/ui/theme';

const ICONS = { index: 'home', appointments: 'calendar', records: 'folder-heart', finance: 'wallet', profile: 'user' } as const;

export default function PatientTabs() {
  const { ready, user, role } = useAuth();
  if (ready && (!user || role !== 'patient')) return <Redirect href="/" />;
  return (
    <Tabs
      tabBar={(p) => <FloatingTabBar {...p} icons={ICONS} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Главная' }} />
      <Tabs.Screen name="appointments" options={{ title: 'Записи' }} />
      <Tabs.Screen name="records" options={{ title: 'Медкарта' }} />
      <Tabs.Screen name="finance" options={{ title: 'Финансы' }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль' }} />
    </Tabs>
  );
}
