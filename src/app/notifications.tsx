import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi, useAuth, useClinics } from '@/lib/auth';
import { Empty, ErrorState, IconBubble, Loading, Row, Screen, T, type IconName } from '@/ui/components';
import { colors, radius } from '@/ui/theme';

interface Item { id: number; kind: string; title: string; body: string; link: string | null; createdAt: number; read: boolean }

const ICON: Record<string, IconName> = { reminder: 'calendar-clock', booking: 'calendar-check', cancel: 'calendar-x', protocol: 'file', chat: 'chat' };
const when = (ts: number) =>
  new Date(ts * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Notifications() {
  const { role } = useAuth();
  const r = role ?? 'patient';
  const clinics = useClinics(r);
  const b = clinics.selected;
  const q = useApi<{ items: Item[]; unread: number }>(b ? `/notifications?role=${r}&branch_id=${b.id}` : null);

  // Отмечаем прочитанными после открытия списка.
  useEffect(() => {
    if (q.data?.unread) void api(`/notifications?role=${r}`, { method: 'POST', body: {} }).catch(() => undefined);
  }, [q.data, r]);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      {q.loading && !q.data ? <Loading text="Проверяем уведомления…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && !q.data.items.length ? <Empty icon="bell" title="Уведомлений нет" text="Здесь появятся напоминания о приёмах, новые заключения и сообщения врачей." /> : null}
      {q.data?.items.map((n) => (
        <Pressable
          key={n.id}
          onPress={() => n.link && router.push(n.link as never)}
          style={({ pressed }) => [st.item, !n.read && st.unread, pressed && { opacity: 0.85 }]}
        >
          <IconBubble name={ICON[n.kind] ?? 'bell'} size={44} bg={n.read ? colors.bgDeep : colors.primarySoft} color={n.read ? colors.muted : colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="h3" style={{ flex: 1 }}>{n.title}</T>
              {!n.read ? <View style={st.dot} /> : null}
            </Row>
            {n.body ? <T variant="small">{n.body}</T> : null}
            <T variant="small" color={colors.faint}>{when(n.createdAt)}</T>
          </View>
        </Pressable>
      ))}
      <T variant="small" style={{ textAlign: 'center', marginTop: 8 }}>WhatsApp-уведомления клиники приходят как раньше — через MyDoc (Green API).</T>
    </Screen>
  );
}

const st = StyleSheet.create({
  item: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.card },
  unread: { borderWidth: 1.5, borderColor: colors.primarySoft },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
});
