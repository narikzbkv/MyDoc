import { router } from 'expo-router';

import { useAuth } from '@/lib/auth';

import { Button } from './components';

export function RoleSwitch() {
  const { user, role, switchRole, otherRoleAvailable } = useAuth();
  const other = role === 'patient' ? 'doctor' : 'patient';
  const label = other === 'doctor' ? 'кабинет врача' : 'кабинет пациента';
  if (user?.roles.includes(other)) {
    return (
      <Button
        title={`Перейти в ${label}`}
        icon="swap-horizontal"
        variant="secondary"
        onPress={async () => {
          await switchRole(other);
          router.replace(other === 'doctor' ? '/doctor' : '/patient');
        }}
      />
    );
  }
  if (otherRoleAvailable === other) {
    return (
      <Button
        title={`Войти также как ${other === 'doctor' ? 'врач' : 'пациент'}`}
        icon="person-add-outline"
        variant="secondary"
        onPress={() => router.push({ pathname: '/login', params: { role: other, add: '1' } })}
      />
    );
  }
  return null;
}
