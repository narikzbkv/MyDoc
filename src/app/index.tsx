import { Redirect } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { useLock } from '@/lib/lock';
import { BootScreen } from '@/ui/components';

export default function Index() {
  const { ready, user, role } = useAuth();
  const lock = useLock();
  if (!ready || !lock.ready) return <BootScreen />;
  if (!user || !role) return <Redirect href="/login" />;
  if (!lock.hasPin) return <Redirect href="/pin-setup" />;
  return <Redirect href={role === 'doctor' ? '/doctor' : '/patient'} />;
}
