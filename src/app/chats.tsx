import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApi, useAuth, useClinics } from '@/lib/auth';
import { Empty, ErrorState, Icon, IconBubble, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { Avatar } from '@/ui/domain';
import { colors, fonts, radius } from '@/ui/theme';

export interface ChatSummary {
  id: number; kind: 'support' | 'doctor'; branchId: number; title: string; patientId: number; doctorId: number; lastText: string; lastAt: number; unread: number;
}

const timeOf = (ts: number) => {
  const d = new Date(ts * 1000);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
};

function ChatRow({ c, support }: { c: ChatSummary; support?: boolean }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(c.id), title: c.title } })} style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}>
      {support ? <IconBubble name="headset" size={56} bg={colors.primary} color="#fff" /> : <Avatar name={c.title} size={56} />}
      <View style={{ flex: 1, gap: 3 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="h3" numberOfLines={1} style={{ flex: 1 }}>{c.title}</T>
          {c.lastText ? <T variant="small">{timeOf(c.lastAt)}</T> : null}
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="small" numberOfLines={1} style={{ flex: 1 }}>{c.lastText || (support ? 'Ваш помощник по всем вопросам MyDoc' : 'Напишите врачу — например, уточните подготовку')}</T>
          {c.unread ? (
            <View style={st.badge}>
              <T variant="caption" color="#fff" style={{ fontFamily: fonts.bold }}>{c.unread}</T>
            </View>
          ) : null}
        </Row>
      </View>
    </Pressable>
  );
}

/** Чаты: сверху — служба поддержки, ниже — чаты с врачами (появляются после записи на приём). */
export default function Chats() {
  const { role } = useAuth();
  const r = role ?? 'patient';
  const clinics = useClinics(r);
  const branch = clinics.selected;
  const q = useApi<{ support: ChatSummary; doctors: ChatSummary[] } | ChatSummary[]>(
    branch ? `/chats?role=${r}&branch_id=${branch.id}` : null,
    { refetchOnFocus: true },
  );
  const data = q.data;
  const patientData = data && !Array.isArray(data) ? data : null;
  const doctorData = Array.isArray(data) ? data : null;

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      {q.loading && !data ? <Loading text="Загружаем чаты…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}

      {patientData ? (
        <>
          <View style={st.supportBox}>
            <ChatRow c={patientData.support} support />
            <View style={[st.sep, { backgroundColor: 'rgba(36,87,230,0.12)' }]} />
            <Pressable onPress={() => router.push('/assistant')} style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}>
              <IconBubble name="ai" size={56} bg="#6A5CF0" color="#fff" />
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="h3">AI-ассистент</T>
                <T variant="small" numberOfLines={1}>Анализы, обследования, выбор врача</T>
              </View>
              <Icon name="chevron-right" size={18} color={colors.primary} />
            </Pressable>
          </View>
          <Section title="Мои врачи">
            {patientData.doctors.length ? (
              <View style={st.list}>
                {patientData.doctors.map((c, i) => (
                  <View key={c.id}>
                    {i ? <View style={st.sep} /> : null}
                    <ChatRow c={c} />
                  </View>
                ))}
              </View>
            ) : (
              <Empty icon="chat" title="Пока нет чатов с врачами" text="Чат с врачом появляется после записи на приём к нему." />
            )}
          </Section>
          <Row gap={8} style={{ paddingHorizontal: 4 }}>
            <Icon name="shield" size={15} color={colors.faint} />
            <T variant="small" style={{ flex: 1 }}>Переписка видна только вам и врачу. Показаны врачи филиала «{branch?.name}».</T>
          </Row>
        </>
      ) : null}

      {doctorData ? (
        <>
          <Notice text="Чаты с пациентами выбранного филиала. Пациент может написать вам после записи на приём; вы — из карточки пациента." />
          {doctorData.length ? (
            <View style={st.list}>
              {doctorData.map((c, i) => (
                <View key={c.id}>
                  {i ? <View style={st.sep} /> : null}
                  <ChatRow c={c} />
                </View>
              ))}
            </View>
          ) : (
            <Empty icon="chat" title="Сообщений пока нет" />
          )}
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  supportBox: { backgroundColor: colors.primarySoft, borderRadius: radius.xl, paddingHorizontal: 14, paddingVertical: 6 },
  list: { backgroundColor: colors.card, borderRadius: radius.xl, paddingHorizontal: 14, paddingVertical: 4 },
  sep: { height: 1, backgroundColor: colors.line, marginLeft: 70 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
