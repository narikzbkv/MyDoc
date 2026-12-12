import { View } from 'react-native';

import { useAuth, useClinics } from '@/lib/auth';
import { fmtPhone } from '@/lib/format';
import { Button, Card, InfoLine, Notice, Row, Screen, Section, T } from '@/ui/components';
import { Avatar } from '@/ui/domain';
import { RoleSwitch } from '@/ui/role-switch';

export default function DoctorProfile() {
  const { user, logout } = useAuth();
  const clinics = useClinics('doctor');
  return (
    <Screen>
      <Card>
        <Row gap={12}>
          <Avatar name={user?.doctorName ?? '?'} />
          <View style={{ flex: 1 }}>
            <T variant="h2">{user?.doctorName}</T>
            <T variant="small">{fmtPhone(user?.phone ?? '')}</T>
          </View>
        </Row>
      </Card>
      <Section title="Доступные клиники">
        <Card>
          {clinics.list.map((c) => (
            <InfoLine key={c.id} icon="business-outline" text={`${c.name} · ${c.legalName}`} />
          ))}
        </Card>
      </Section>
      <Notice text="Права доступа проверяются на сервере для каждого запроса: вы видите только клиники и пациентов, к которым у вас есть доступ в MyDoc." />
      <RoleSwitch />
      <Button title="Выйти" variant="danger" icon="log-out-outline" onPress={logout} />
    </Screen>
  );
}
