import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

import { api } from '@/lib/api';
import { useApi } from '@/lib/auth';
import { tr } from '@/lib/i18n';
import { dropDraft, isQueued, loadDraft, saveDraft } from '@/lib/offline';
import { Button, Chip, Input, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import type { VisitState } from '@/ui/visit';

interface Q { complaints: string; since: string; meds: string; allergies: string; chronic: string; notes: string }
const EMPTY: Q = { complaints: '', since: '', meds: '', allergies: '', chronic: '', notes: '' };
const SINCE = ['Сегодня', '2–3 дня', 'Неделю', 'Месяц', 'Больше месяца', 'Плановый осмотр'];

/** Анкета перед приёмом: пациент заполняет заранее, врач видит в карточке до начала приёма. */
export default function Questionnaire() {
  const { recordId } = useLocalSearchParams<{ recordId: string }>();
  const st = useApi<VisitState>(`/patient/visit?record_id=${recordId}`);
  const profile = useApi<{ settings: { allergies: string } }>('/patient/profile');
  const [q, setQ] = useState<Q | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const draftKey = `q:${recordId}`;

  // Начальные значения: черновик → сохранённая анкета → аллергии из профиля.
  useEffect(() => {
    if (q || st.loading) return;
    void loadDraft<Q>(draftKey).then((d) => {
      setQ(d ?? { ...EMPTY, ...((st.data?.questionnaire as Q | null) ?? {}), allergies: (st.data?.questionnaire as Q | null)?.allergies || profile.data?.settings.allergies || '' });
    });
  }, [q, st.loading, st.data, profile.data, draftKey]);

  const set = (k: keyof Q, v: string) => {
    const next = { ...(q ?? EMPTY), [k]: v };
    setQ(next);
    void saveDraft(draftKey, next);
  };

  const submit = async () => {
    if (!q) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api('/patient/visit', { method: 'POST', body: { record_id: Number(recordId), action: 'questionnaire', questionnaire: q }, queue: 'questionnaire' });
      await dropDraft(draftKey);
      if (isQueued(r)) setErr(tr('Нет интернета — анкета сохранена и уйдёт врачу, когда появится связь.'));
      else router.back();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!q) return <Screen><Loading text="Открываем анкету…" /></Screen>;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Screen>
        <Notice icon="clipboard" text="Ответы увидит только ваш врач перед приёмом. Черновик сохраняется на телефоне — можно заполнить без интернета." />
        <Section title="Что беспокоит">
          <Input value={q.complaints} onChangeText={(v) => set('complaints', v)} multiline placeholder="Опишите жалобы своими словами" />
          <T variant="label">Как давно</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {SINCE.map((x) => (
              <Chip key={x} label={x} active={q.since === x} onPress={() => set('since', q.since === x ? '' : x)} />
            ))}
          </Row>
        </Section>
        <Section title="Здоровье">
          <Input label="Принимаемые лекарства" value={q.meds} onChangeText={(v) => set('meds', v)} multiline placeholder="Название и дозировка" />
          <Input label="Аллергии" value={q.allergies} onChangeText={(v) => set('allergies', v)} placeholder="Например: пенициллин" />
          <Input label="Хронические заболевания" value={q.chronic} onChangeText={(v) => set('chronic', v)} placeholder="Например: гипертония" />
          <Input label="Что ещё важно знать врачу" value={q.notes} onChangeText={(v) => set('notes', v)} multiline />
        </Section>
        {err ? <Notice tone="warning" icon="alert" text={err} /> : null}
        <Button title="Отправить врачу" icon="send" loading={busy} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
