import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi } from '@/lib/auth';
import { todayKz } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { isQueued } from '@/lib/offline';
import type { Appointment } from '@/lib/types';

import { Button, Card, Icon, IconBubble, Input, Notice, Row, T } from './components';
import { colors } from './theme';

export interface VisitState {
  recordId: number; confirm: 'yes' | 'no' | null; arrivedAt: number | null;
  questionnaire: Record<string, string> | null; stars: number | null; review: string | null;
}

/**
 * Действия пациента по записи: подтверждение визита, «Я в клинике», анкета перед приёмом, отзыв после.
 * Уменьшают неявки и экономят время врача; врач видит отметки в расписании.
 */
export function VisitActions({ a, onCancel }: { a: Appointment; onCancel: () => void }) {
  const q = useApi<VisitState>(`/patient/visit?record_id=${a.id}`, { refetchOnFocus: true });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const st = q.data;

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setErr(null);
    try {
      const r = await api<VisitState>('/patient/visit', { method: 'POST', body: { record_id: a.id, action, ...extra }, queue: 'visit' });
      if (isQueued(r)) setNote(tr('Нет интернета — отправим автоматически, когда появится связь.'));
      else await q.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const isToday = a.date === todayKz();
  const [nowTs] = useState(() => Date.now() / 1000);
  const soon = a.upcoming && a.start - nowTs < 72 * 3600;

  if (a.cancelled) return null;

  return (
    <View style={{ gap: 10 }}>
      {a.upcoming && soon ? (
        <Card tone={st?.confirm === 'yes' ? colors.successSoft : colors.primarySoft} style={{ gap: 10 }}>
          {st?.confirm === 'yes' ? (
            <Row gap={10}>
              <Icon name="circle-check" size={22} color={colors.success} />
              <T variant="h3" style={{ flex: 1 }}>Вы подтвердили визит</T>
            </Row>
          ) : (
            <>
              <T variant="h3">Подтвердите визит</T>
              <T variant="small">Так клиника узнает, что вы придёте. Если планы изменились — освободите время для других пациентов.</T>
              <Row gap={8}>
                <Button title="Приду" icon="check" small loading={busy === 'confirm'} onPress={() => act('confirm')} style={{ flex: 1 }} />
                <Button title="Не смогу" icon="calendar-x" variant="danger" small onPress={onCancel} style={{ flex: 1 }} />
              </Row>
            </>
          )}
        </Card>
      ) : null}

      {a.upcoming && isToday ? (
        st?.arrivedAt ? (
          <Notice tone="success" icon="hospital" text="Врач получил отметку, что вы в клинике. Ожидайте приглашения." />
        ) : (
          <Button title="Я в клинике" icon="pin" variant="accent" loading={busy === 'arrived'} onPress={() => act('arrived')} />
        )
      ) : null}

      {a.upcoming ? (
        <Card onPress={() => router.push({ pathname: '/questionnaire', params: { recordId: String(a.id) } })}>
          <Row gap={12}>
            <IconBubble name="clipboard" size={44} bg={st?.questionnaire ? colors.successSoft : colors.skySoft} color={st?.questionnaire ? colors.success : '#0B7DB8'} />
            <View style={{ flex: 1 }}>
              <T variant="h3">{st?.questionnaire ? 'Анкета заполнена' : 'Анкета перед приёмом'}</T>
              <T variant="small">Жалобы, лекарства, аллергии — врач увидит заранее и не потратит на это время приёма</T>
            </View>
            <Icon name="chevron-right" size={18} color={colors.faint} />
          </Row>
        </Card>
      ) : null}

      {!a.upcoming && a.status !== 3 ? (
        <Card style={{ gap: 10 }}>
          <T variant="h3">{st?.stars ? 'Ваш отзыв' : 'Оцените приём'}</T>
          <Row gap={6}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} disabled={Boolean(st?.stars)} onPress={() => setStars(n)} hitSlop={6}>
                <Icon name="star" size={32} color={colors.warning} fill={(st?.stars ?? stars) >= n ? colors.warning : undefined} />
              </Pressable>
            ))}
          </Row>
          {st?.stars ? (
            st.review ? <T>{st.review}</T> : null
          ) : stars ? (
            <>
              <Input value={review} onChangeText={setReview} placeholder="Что понравилось или что улучшить?" multiline />
              <Button title="Отправить отзыв" icon="send" small loading={busy === 'review'} onPress={() => act('review', { stars, review })} />
            </>
          ) : (
            <T variant="small">Отзыв увидят врач и руководитель клиники</T>
          )}
        </Card>
      ) : null}

      {note ? <Notice icon="offline" text={note} /> : null}
      {err ? <Notice tone="warning" icon="alert" text={err} /> : null}
    </View>
  );
}
