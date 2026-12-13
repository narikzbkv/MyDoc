import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isQueued } from '@/lib/offline';
import { ErrorState, Icon, Loading, Row, T } from '@/ui/components';
import { colors, fonts, radius } from '@/ui/theme';
import { MicButton, useDictation } from '@/ui/voice';
import { tr } from '@/lib/i18n';

interface Msg { id: number; sender: 'patient' | 'doctor' | 'support' | 'system'; senderName: string; text: string; createdAt: number }
interface ChatData { chat: { id: number; kind: 'support' | 'doctor'; title: string }; messages: Msg[] }

const hhmm = (ts: number) => new Date(ts * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export default function Chat() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { role } = useAuth();
  const me = role === 'doctor' ? 'doctor' : 'patient';
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chatTitle, setTitle] = useState(title ?? 'Чат');
  const [kind, setKind] = useState<'support' | 'doctor'>('doctor');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const last = useRef(0);
  const voice = useDictation((t) => setText((cur) => (cur.trim() ? `${cur.trim()} ${t}` : t)));
  const list = useRef<FlatList<Msg>>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<ChatData>(`/chats/${id}?role=${me}&after=${last.current}`);
      setTitle(d.chat.title);
      setKind(d.chat.kind);
      if (d.messages.length) {
        last.current = d.messages[d.messages.length - 1].id;
        setMsgs((m) => [...m, ...d.messages.filter((x) => !m.some((y) => y.id === x.id))]);
      }
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id, me]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000); // опрос новых сообщений
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const r = await api(`/chats/${id}?role=${me}`, { method: 'POST', body: { text: body }, queue: 'chat' });
      setText('');
      if (isQueued(r)) {
        // Без сети: показываем сообщение как «ожидает отправки», уйдёт из очереди автоматически.
        setMsgs((m) => [...m, { id: -Date.now(), sender: me, senderName: '', text: body, createdAt: Math.floor(Date.now() / 1000) }]);
      } else {
        await load();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: chatTitle }} />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
          {loading ? <Loading text="Открываем чат…" /> : null}
          {error && !msgs.length ? <View style={{ padding: 16 }}><ErrorState message={error} onRetry={load} /></View> : null}
          <FlatList
            ref={list}
            data={msgs}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: 16, gap: 8 }}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
            ListHeaderComponent={
              kind === 'support' ? (
                <Row gap={8} style={st.hint}>
                  <Icon name="headset" size={16} color={colors.primary} />
                  <T variant="small" style={{ flex: 1 }}>Служба поддержки MyDoc: запись, вход, оплаты, документы.</T>
                </Row>
              ) : (
                <Row gap={8} style={st.hint}>
                  <Icon name="shield" size={16} color={colors.primary} />
                  <T variant="small" style={{ flex: 1 }}>Чат не заменяет приём. При ухудшении самочувствия звоните 103.</T>
                </Row>
              )
            }
            renderItem={({ item }) => {
              const mine = item.sender === me;
              return (
                <View style={[st.bubble, mine ? st.mine : st.theirs]}>
                  {!mine ? <T variant="caption" color={colors.primary}>{item.senderName.toUpperCase()}</T> : null}
                  <T color={mine ? '#fff' : colors.text}>{item.text}</T>
                  <T variant="small" color={mine ? 'rgba(255,255,255,0.7)' : colors.faint} style={{ alignSelf: 'flex-end', fontSize: 11 }}>
                    {item.id < 0 ? '⏳ ' : ''}{hhmm(item.createdAt)}
                  </T>
                </View>
              );
            }}
          />
          {voice.error ? <T variant="small" color={colors.danger} style={{ paddingHorizontal: 16 }}>{voice.error}</T> : null}
          <View style={st.inputBar}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={tr('Сообщение…')}
              placeholderTextColor={colors.faint}
              style={st.input}
              multiline
              maxLength={2000}
            />
            <MicButton light size={46} state={voice.state} onPress={() => void voice.toggle()} />
            <Pressable onPress={send} disabled={!text.trim() || sending} style={[st.send, (!text.trim() || sending) && { opacity: 0.5 }]}>
              <Icon name="send" size={20} color="#fff" />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </>
  );
}

const st = StyleSheet.create({
  hint: { backgroundColor: colors.skySoft, borderRadius: radius.md, padding: 10, marginBottom: 6 },
  bubble: { maxWidth: '82%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderBottomLeftRadius: 6 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 10, paddingHorizontal: 14, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line },
  input: { flex: 1, minHeight: 46, maxHeight: 120, borderRadius: 23, backgroundColor: colors.card, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
