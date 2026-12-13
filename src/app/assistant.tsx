import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/api';
import { useApi, useClinics } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { Protocol } from '@/lib/types';
import { Card, ErrorState, Icon, IconBubble, Loading, Row, Sheet, T, type IconName } from '@/ui/components';
import { colors, fonts, radius } from '@/ui/theme';
import { MicButton, useDictation } from '@/ui/voice';

interface AiAction { kind: 'book'; title: string; serviceId?: number; serviceName?: string; staffId?: number; staffName?: string }
interface AiMessage { id: number; role: 'user' | 'assistant'; text: string; actions: AiAction[]; urgent?: boolean; createdAt: number }

const SKILLS: { icon: IconName; title: string; text: string; prompt?: string; kind?: 'photo' | 'doc' }[] = [
  { icon: 'test-tubes', title: 'Разобрать анализы', text: 'Сфотографируйте бланк — объясню показатели', kind: 'photo' },
  { icon: 'file', title: 'Объяснить заключение', text: 'Из вашей медкарты простыми словами', kind: 'doc' },
  { icon: 'flask', title: 'Какие анализы сдать', text: 'Подберу обследования в этой клинике', prompt: 'Какие анализы и обследования мне стоит пройти? Задай уточняющие вопросы, если нужно.' },
  { icon: 'stethoscope', title: 'К какому врачу идти', text: 'Опишите симптомы — подберу специалиста', prompt: 'Помоги выбрать врача. Мои симптомы: ' },
  { icon: 'clipboard', title: 'Подготовка к приёму', text: 'Что взять и какие вопросы задать', prompt: 'Как подготовиться к моему ближайшему приёму и какие вопросы задать врачу?' },
];

export default function Assistant() {
  const params = useLocalSearchParams<{ protocolId?: string }>();
  const clinics = useClinics('patient');
  const branch = clinics.selected;
  const q = useApi<{ enabled: boolean; messages: AiMessage[] }>(branch ? `/ai/chat?branch_id=${branch.id}` : null);
  const protocols = useApi<Protocol[]>('/patient/protocols');
  const [msgs, setMsgs] = useState<AiMessage[] | null>(null);
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docs, setDocs] = useState(false);
  const list = useRef<FlatList<AiMessage>>(null);
  const autoSent = useRef(false);
  const voice = useDictation((t) => setText((cur) => (cur.trim() ? `${cur.trim()} ${t}` : t)));

  const messages = msgs ?? q.data?.messages ?? [];
  const myDocs = (protocols.data ?? []).filter((p) => p.branchId === branch?.id);

  const send = async (opts: { text?: string; protocolId?: string } = {}) => {
    if (!branch || busy) return;
    const body = (opts.text ?? text).trim();
    if (!body && !image && !opts.protocolId) return;
    setBusy(true);
    setError(null);
    const pending: AiMessage = { id: -Date.now(), role: 'user', text: body || (image ? `📷 ${tr('Фото')}` : '📄'), actions: [], createdAt: Date.now() / 1000 };
    setMsgs([...messages, pending]);
    setText('');
    const img = image;
    setImage(null);
    try {
      const r = await api<{ messages: AiMessage[] }>('/ai/chat', { method: 'POST', body: { branch_id: branch.id, text: body, image: img ?? undefined, protocolId: opts.protocolId } });
      setMsgs((m) => [...(m ?? []).filter((x) => x.id !== pending.id), ...r.messages]);
    } catch (e) {
      setError((e as Error).message);
      setMsgs((m) => (m ?? []).filter((x) => x.id !== pending.id));
      setText(body);
      setImage(img);
    } finally {
      setBusy(false);
    }
  };

  // Переход «Спросить ассистента» из заключения — сразу разбираем документ.
  useEffect(() => {
    if (params.protocolId && q.data && !autoSent.current) {
      autoSent.current = true;
      void send({ protocolId: params.protocolId });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- однократный автозапуск
  }, [params.protocolId, q.data]);

  const pickImage = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], base64: true, quality: 0.6 };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError(tr('Разрешите доступ к камере в настройках телефона'));
        return;
      }
    }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const a = r.assets?.[0];
    if (!r.canceled && a?.base64) setImage(`data:${a.mimeType && /png|webp/.test(a.mimeType) ? a.mimeType : 'image/jpeg'};base64,${a.base64}`);
  };

  const clear = async () => {
    if (!branch) return;
    await api(`/ai/chat?branch_id=${branch.id}`, { method: 'DELETE' }).catch(() => undefined);
    setMsgs([]);
  };

  const book = (a: AiAction) => {
    if (!branch) return;
    router.push({
      pathname: '/book',
      params: {
        branchId: String(branch.id),
        ...(a.serviceId ? { serviceId: String(a.serviceId), serviceName: a.serviceName ?? '' } : {}),
        ...(a.staffId ? { staffId: String(a.staffId), staffName: a.staffName ?? '' } : {}),
      },
    });
  };

  const header = (
    <View style={{ gap: 12, marginBottom: 6 }}>
      <View style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
        <LinearGradient colors={['#1D4BD6', '#6A5CF0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 18, gap: 8 }}>
          <Row gap={12}>
            <IconBubble name="ai" size={52} bg="rgba(255,255,255,0.2)" color="#fff" />
            <View style={{ flex: 1 }}>
              <T variant="h2" color="#fff">AI-ассистент</T>
              <T variant="small" color="rgba(255,255,255,0.85)">{branch?.name ?? ''}</T>
            </View>
          </Row>
          <T variant="small" color="rgba(255,255,255,0.9)">Разберу анализы и заключения, подскажу обследования и врача в вашей клинике. Я не ставлю диагноз — итоговое решение за врачом.</T>
        </LinearGradient>
      </View>
      {!messages.length ? (
        <View style={{ gap: 8 }}>
          {SKILLS.map((sk) => (
            <Card
              key={sk.title}
              onPress={() => {
                if (sk.kind === 'photo') void pickImage(false);
                else if (sk.kind === 'doc') setDocs(true);
                else if (sk.prompt?.endsWith(': ')) setText(tr(sk.prompt));
                else if (sk.prompt) void send({ text: tr(sk.prompt) });
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}
            >
              <IconBubble name={sk.icon} size={44} bg={colors.skySoft} color="#0B7DB8" />
              <View style={{ flex: 1 }}>
                <T variant="h3">{sk.title}</T>
                <T variant="small">{sk.text}</T>
              </View>
              <Icon name="chevron-right" size={18} color={colors.faint} />
            </Card>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: tr('AI-ассистент'),
          headerRight: () =>
            messages.length ? (
              <Pressable onPress={clear} hitSlop={10} accessibilityLabel={tr('Очистить диалог')}>
                <Icon name="refresh" size={22} color={colors.primary} />
              </Pressable>
            ) : undefined,
        }}
      />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
          {q.loading && !q.data ? <Loading text="Открываем ассистента…" /> : null}
          {q.error && !q.data ? <View style={{ padding: 16 }}><ErrorState message={q.error} onRetry={q.reload} /></View> : null}
          <FlatList
            ref={list}
            data={messages}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            onContentSizeChange={() => messages.length && list.current?.scrollToEnd({ animated: true })}
            ListHeaderComponent={header}
            ListFooterComponent={
              busy ? (
                <Row gap={10} style={[st.bubble, st.theirs]}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <T variant="small">Думаю…</T>
                </Row>
              ) : undefined
            }
            renderItem={({ item }) => {
              const mine = item.role === 'user';
              return (
                <View style={{ gap: 6 }}>
                  <View style={[st.bubble, mine ? st.mine : st.theirs, item.urgent && st.urgent]}>
                    {!mine ? (
                      <Row gap={6}>
                        <Icon name={item.urgent ? 'alert' : 'ai'} size={14} color={item.urgent ? colors.danger : colors.primary} />
                        <T variant="caption" color={item.urgent ? colors.danger : colors.primary}>{item.urgent ? tr('ВАЖНО') : tr('АССИСТЕНТ')}</T>
                      </Row>
                    ) : null}
                    <T color={mine ? '#fff' : colors.text}>{item.text}</T>
                  </View>
                  {item.actions.map((a, i) => (
                    <Pressable key={i} onPress={() => book(a)} style={({ pressed }) => [st.action, pressed && { opacity: 0.85 }]}>
                      <Icon name="calendar-plus" size={18} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <T variant="label" color={colors.primaryDark} numberOfLines={1}>{a.title}</T>
                        {a.staffName && a.serviceName ? <T variant="small" numberOfLines={1}>{a.staffName}</T> : null}
                      </View>
                      <T variant="label" color={colors.primary}>Записаться</T>
                    </Pressable>
                  ))}
                </View>
              );
            }}
          />
          {error ? <T variant="small" color={colors.danger} style={{ paddingHorizontal: 16 }}>{error}</T> : null}
          {voice.error ? <T variant="small" color={colors.danger} style={{ paddingHorizontal: 16 }}>{voice.error}</T> : null}
          {image ? (
            <Row gap={8} style={{ paddingHorizontal: 16, paddingTop: 6 }}>
              <Icon name="gallery" size={18} color={colors.primary} />
              <T variant="small" style={{ flex: 1 }}>Фото прикреплено — добавьте вопрос или отправьте</T>
              <Pressable onPress={() => setImage(null)} hitSlop={8}>
                <Icon name="x" size={18} color={colors.faint} />
              </Pressable>
            </Row>
          ) : null}
          <View style={st.inputBar}>
            <Pressable onPress={() => void pickImage(Platform.OS !== 'web')} onLongPress={() => void pickImage(false)} hitSlop={6} style={st.round} accessibilityLabel={tr('Фото анализов')}>
              <Icon name="camera" size={22} color={colors.primary} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={tr('Спросите про анализы, врача…')}
              placeholderTextColor={colors.faint}
              style={st.input}
              multiline
              maxLength={3000}
            />
            {text.trim() || image ? (
              <Pressable onPress={() => void send()} disabled={busy} style={[st.send, busy && { opacity: 0.5 }]}>
                <Icon name="send" size={20} color="#fff" />
              </Pressable>
            ) : (
              <MicButton size={46} state={voice.state} onPress={() => void voice.toggle()} />
            )}
          </View>
          <T variant="small" style={{ textAlign: 'center', fontSize: 11, paddingBottom: 6, paddingHorizontal: 16 }}>
            Ответы ИИ справочные и не заменяют врача. Сообщения обрабатываются сервисом OpenAI.
          </T>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Sheet visible={docs} onClose={() => setDocs(false)} title="Какое заключение объяснить?">
        {protocols.loading && !protocols.data ? <Loading compact /> : null}
        {protocols.data && !myDocs.length ? <T variant="small">В этой клинике заключений пока нет.</T> : null}
        {myDocs.slice(0, 12).map((p) => (
          <Card
            key={p.id}
            onPress={() => {
              setDocs(false);
              void send({ protocolId: p.id });
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <IconBubble name="file" size={40} bg={colors.skySoft} color="#0B7DB8" />
            <View style={{ flex: 1 }}>
              <T variant="h3" numberOfLines={1}>{p.title}</T>
              <T variant="small">{fmtDate(p.date)} · {p.doctorName}</T>
            </View>
          </Card>
        ))}
      </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  bubble: { maxWidth: '88%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderBottomLeftRadius: 6 },
  urgent: { backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.danger },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, paddingHorizontal: 12, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 46, maxHeight: 120, borderRadius: 23, backgroundColor: colors.card, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
