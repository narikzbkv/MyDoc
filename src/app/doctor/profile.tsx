import { View } from 'react-native';

import { useAuth, useClinics } from '@/lib/auth';
import { useLock } from '@/lib/lock';
import { fmtPhone } from '@/lib/format';
import { Button, Card, InfoLine, Notice, Row, Screen, Section, T, Toggle } from '@/ui/components';
import { AppHeader } from '@/ui/header';
import { Avatar } from '@/ui/domain';
import { LangSwitch } from '@/ui/lang-switch';
import { RoleSwitch } from '@/ui/role-switch';

export default function DoctorProfile() {
  const { user, logout } = useAuth();
  const lock = useLock();
  const clinics = useClinics('doctor');
  return (
    <Screen edges={['top']} tabs header={<AppHeader role="doctor" title="ПРОФИЛЬ ВРАЧА" />}>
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
            <InfoLine key={c.id} icon="hospital" text={`${c.name} · ${c.legalName}`} />
          ))}
        </Card>
      </Section>
      <Notice text="Права доступа проверяются на сервере для каждого запроса: вы видите только клиники и пациентов, к которым у вас есть доступ в MyDoc." />
      <Section title="Язык приложения">
        <Card>
          <LangSwitch />
        </Card>
      </Section>
      <Section title="Безопасность">
        <Card>
          <Toggle
            icon="face-id"
            label={`Вход по ${lock.bioLabel}`}
            hint={lock.bioAvailable ? 'Вместо ввода кода при открытии' : 'Недоступно на этом устройстве'}
            value={lock.bioEnabled}
            onChange={(v) => void lock.setBioEnabled(v)}
          />
        </Card>
      </Section>
      <RoleSwitch />
      <Button
        title="Выйти"
        variant="danger"
        icon="logout"
        onPress={async () => {
          await lock.clear();
          await logout();
        }}
      />
    </Screen>
  );
}
