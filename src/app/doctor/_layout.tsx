import { Redirect, Tabs } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { FloatingTabBar } from '@/ui/tabbar';
import { colors } from '@/ui/theme';

const ICONS = { index: 'calendar', stats: 'activity', templates: 'notebook', profile: 'user' } as const;

export default function DoctorTabs() {
  const { ready, user, role } = useAuth();
  if (ready && (!user || role !== 'doctor')) return <Redirect href="/" />;
  return (
    <Tabs
      tabBar={(p) => <FloatingTabBar {...p} icons={ICONS} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Расписание' }} />
      <Tabs.Screen name="stats" options={{ title: 'Аналитика' }} />
      <Tabs.Screen name="templates" options={{ title: 'Шаблоны' }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль' }} />
    </Tabs>
  );
}
