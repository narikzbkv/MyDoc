import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { colors } from '@/ui/theme';

export default function Index() {
  const { ready, user, role } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.navy} />
      </View>
    );
  }
  if (!user || !role) return <Redirect href="/login" />;
  return <Redirect href={role === 'doctor' ? '/doctor' : '/patient'} />;
}
