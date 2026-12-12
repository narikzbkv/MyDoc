import { View } from 'react-native';

import { useApi, useAuth } from '@/lib/auth';
import { fmtPhone } from '@/lib/format';
import { Button, Card, ErrorState, InfoLine, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { Avatar } from '@/ui/domain';
import { RoleSwitch } from '@/ui/role-switch';

interface ProfileCard {
  id: number; fio: string; dob: string; sex: string; phone: string; iin: string; address: string; branchName: string;
  notifications: boolean; onlineAccess: boolean;
}

export default function Profile() {
  const { user, logout } = useAuth();
  const q = useApi<{ cards: ProfileCard[] }>('/patient/profile');

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <Card>
        <Row gap={12}>
          <Avatar name={user?.patientName ?? '?'} />
          <View style={{ flex: 1 }}>
            <T variant="h2">{user?.patientName}</T>
            <T variant="small">{fmtPhone(user?.phone ?? '')}</T>
          </View>
        </Row>
      </Card>

      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data?.cards.map((c) => (
        <Section key={c.id} title={`Карточка · ${c.branchName}`}>
          <Card>
            <InfoLine icon="id-card-outline" text={`ИИН: ${c.iin}`} />
            <InfoLine icon="calendar-outline" text={`Дата рождения: ${c.dob}`} />
            <InfoLine icon="male-female-outline" text={`Пол: ${c.sex}`} />
            <InfoLine icon="call-outline" text={fmtPhone(c.phone)} />
            {c.address ? <InfoLine icon="location-outline" text={c.address} /> : null}
            <InfoLine icon="logo-whatsapp" text={`Уведомления WhatsApp: ${c.notifications ? 'включены' : 'выключены'}`} />
          </Card>
        </Section>
      ))}
      <Notice text="Личные данные изменяются через регистратуру клиники: в API MyDoc нет метода редактирования профиля пациента." />
      <RoleSwitch />
      <Button title="Выйти" variant="danger" icon="log-out-outline" onPress={logout} />
    </Screen>
  );
}
