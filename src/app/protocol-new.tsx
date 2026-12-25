import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { dropDraft, isQueued, loadDraft, saveDraft } from '@/lib/offline';
import { useApi } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { EXTRA_GROUP, type Protocol, type ProtocolField, type ProtocolTemplate } from '@/lib/types';
import { Badge, Button, Card, Chip, ErrorState, Input, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { colors } from '@/ui/theme';
import { MicButton, useDictation, type VoiceState } from '@/ui/voice';

const CHOICE = new Set(['select', 'select2', 'radio']);
const TEXTUAL = new Set(['textarea', 'input', 'text', 'mkb', '']);

function FieldEditor({ f, value, onChange, mic }: { f: ProtocolField; value: string; onChange: (v: string) => void; mic?: ReactNode }) {
  if (CHOICE.has(f.type) && f.options.length) {
    return (
      <View style={{ gap: 8 }}>
        {f.label ? <T variant="label">{f.label}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {f.options.map((o) => (
            <Chip key={o} label={o} active={value.trim() === o.trim()} onPress={() => onChange(value.trim() === o.trim() ? '' : o)} />
          ))}
        </View>
        <Input value={value} onChangeText={onChange} placeholder="Или введите своё значение" />
      </View>
    );
  }
  if (f.type === 'checkbox' && f.options.length) {
    const selected = value.split(',').map((s) => s.trim()).filter(Boolean);
    const toggle = (o: string) => {
      const next = selected.includes(o.trim()) ? selected.filter((s) => s !== o.trim()) : [...selected, o.trim()];
      onChange(next.join(', '));
    };
    return (
      <View style={{ gap: 8 }}>
        {f.label ? <T variant="label">{f.label}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {f.options.map((o) => (
            <Chip key={o} label={o} icon={selected.includes(o.trim()) ? 'circle-check' : undefined} active={selected.includes(o.trim())} onPress={() => toggle(o)} />
          ))}
        </View>
      </View>
    );
  }
  if (f.type === 'numbers') {
    return (
      <Row gap={8} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Input label={f.label} value={value} onChangeText={(v) => onChange(v.replace(/[^\d.,-]/g, ''))} keyboardType="decimal-pad" />
        </View>
        {f.unit ? <T style={{ paddingBottom: 14 }}>{f.unit}</T> : null}
      </Row>
    );
  }
  const multiline = f.type === 'textarea';
  const placeholder = f.type === 'mkb' ? 'Код МКБ-10 и диагноз' : f.type === 'date' ? 'ДД.ММ.ГГГГ' : f.type === 'datetime' ? 'ДД.ММ.ГГГГ ЧЧ:ММ' : undefined;
  return (
    <View style={{ gap: 8 }}>
      {mic ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="label" style={{ flex: 1 }}>{f.label}</T>
          {mic}
        </Row>
      ) : null}
      <Input label={mic ? undefined : f.label || undefined} value={value} onChangeText={onChange} multiline={multiline} placeholder={placeholder} />
      {f.suggestions?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {f.suggestions.map((sug) => (
            <Pressable
              key={sug}
              onPress={() => onChange(value.trim() && multiline ? `${value.trim()}\n${sug}` : sug)}
              style={{ backgroundColor: colors.skySoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, maxWidth: '100%' }}
            >
              <T variant="small" color="#0B7DB8" numberOfLines={1}>+ {sug}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function ProtocolNew() {
  const p = useLocalSearchParams<{ patientId: string; patientName?: string; branchId: string; recordId?: string; editId?: string }>();
  const editing = Boolean(p.editId);
  const tq = useApi<ProtocolTemplate[]>(editing ? null : '/doctor/templates');
  const eq = useApi<Protocol>(editing ? `/protocols/${p.editId}?as=doctor` : null);
  const [tpl, setTpl] = useState<ProtocolTemplate | null>(null);
  const [values, setValues] = useState<string[][]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followDays, setFollowDays] = useState<number | null>(null);
  const [followNote, setFollowNote] = useState('');
  const [restored, setRestored] = useState(false);
  // Голосовой ввод: в конкретное поле или «весь приём» — ИИ раскладывает диктовку по полям шаблона.
  const [target, setTarget] = useState<{ gi: number; fi: number } | 'all' | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [filling, setFilling] = useState(false);
  // Числа, которые прозвучали, но не вошли в протокол, — показываем врачу, чтобы ничего не потерялось.
  const [unplaced, setUnplaced] = useState<string[]>([]);
  // Прошлые протоколы пациента — чтобы скопировать данные из предыдущего осмотра по тому же шаблону.
  const card = useApi<{ protocols: Protocol[] }>(editing ? null : `/doctor/patients/${p.patientId}`);
  const draftKey = (t: ProtocolTemplate) => `proto:${p.patientId}:${p.recordId ?? ''}:${t.id}`;

  const choose = async (t: ProtocolTemplate) => {
    setTpl(t);
    const draft = await loadDraft<string[][]>(draftKey(t));
    setRestored(Boolean(draft));
    setValues(draft ?? t.groups.map((g) => g.fields.map((f) => f.value ?? '')));
  };
  const previous = tpl && !editing ? (card.data?.protocols ?? []).find((x) => x.title === tpl.title) : undefined;
  const copyPrevious = () => {
    if (!tpl || !previous) return;
    setValues(tpl.groups.map((g) => g.fields.map((f, fi) => previous.groups.find((pg) => pg.name === g.name)?.fields[fi]?.value || f.value || '')));
  };
  // Редактирование: структура и значения — из сохранённого протокола.
  useEffect(() => {
    if (!eq.data || tpl) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- инициализация формы данными протокола
    setTpl({ id: eq.data.id, title: eq.data.title, groups: eq.data.groups, usage: 0 });
    setValues(eq.data.groups.map((g) => g.fields.map((f) => f.value ?? '')));
  }, [eq.data, tpl]);

  const setValue = (gi: number, fi: number, v: string) =>
    setValues((prev) => {
      const next = prev.map((row, i) => (i === gi ? row.map((x, j) => (j === fi ? v : x)) : row));
      // Автосохранение черновика на устройстве — ничего не потеряется без сети или при закрытии.
      if (tpl && !editing) void saveDraft(draftKey(tpl), next);
      return next;
    });

  const onDictated = async (text: string) => {
    if (!tpl || !target) return;
    if (target !== 'all') {
      const cur = values[target.gi]?.[target.fi] ?? '';
      setValue(target.gi, target.fi, cur.trim() ? `${cur.trim()} ${text}` : text);
      setTarget(null);
      return;
    }
    setFilling(true);
    setVoiceNote(null);
    setUnplaced([]);
    try {
      const fields = tpl.groups.flatMap((g, gi) =>
        g.name === EXTRA_GROUP
          ? []
          : g.fields.map((f, fi) => ({
              key: `${gi}.${fi}`,
              label: [g.name, f.label].filter(Boolean).join(' / ') || tr('Поле'),
              type: f.type || 'text',
              options: f.options,
              unit: f.unit,
              template: f.template,
            })),
      );
      const r = await api<{ values: Record<string, string>; extra?: string; discarded?: string[]; unplaced?: string[] }>('/ai/fill', { method: 'POST', body: { text, fields } });
      const keys = Object.keys(r.values);
      const extraGi = tpl.groups.findIndex((g) => g.name === EXTRA_GROUP);
      setValues((prev) => {
        const next = prev.map((row, gi) => row.map((v, fi) => r.values[`${gi}.${fi}`] ?? v));
        // Сведения, которым нет поля в шаблоне, дописываются в «Дополнительные данные».
        if (r.extra && extraGi >= 0 && next[extraGi]) {
          const cur = (next[extraGi][0] ?? '').trim();
          next[extraGi] = [cur ? `${cur}\n${r.extra}` : r.extra, ...next[extraGi].slice(1)];
        }
        if (!editing) void saveDraft(draftKey(tpl), next);
        return next;
      });
      const parts = [
        keys.length ? tr('Заполнено полей по диктовке: {0}.', keys.length) : tr('Не удалось разобрать диктовку по полям — попробуйте подробнее.'),
        r.extra ? tr('Сведения без поля в шаблоне — в «Дополнительных данных».') : '',
        r.discarded?.length ? tr('Отсеяно посторонних фраз: {0}.', r.discarded.length) : '',
        keys.length ? tr('Проверьте перед сохранением.') : '',
      ];
      setVoiceNote(parts.filter(Boolean).join(' '));
      setUnplaced(r.unplaced ?? []);
    } catch (e) {
      setVoiceNote((e as Error).message);
    } finally {
      setFilling(false);
      setTarget(null);
    }
  };
  const dictation = useDictation((text) => void onDictated(text));
  // Незаполненные поля — выводятся в конце протокола, чтобы врач ничего не пропустил.
  const missing = tpl
    ? tpl.groups.flatMap((g, gi) =>
        g.name === EXTRA_GROUP ? [] : g.fields.map((f, fi) => ({ gi, fi, f, g })).filter(({ gi: a, fi: b }) => !(values[a]?.[b] ?? '').trim()),
      )
    : [];
  const micFor = (gi: number, fi: number) => {
    const mine = typeof target === 'object' && target?.gi === gi && target?.fi === fi;
    const state: VoiceState = mine ? dictation.state : 'idle';
    return (
      <MicButton
        light
        size={34}
        state={state}
        onPress={() => {
          if (dictation.state !== 'idle' && !mine) return;
          if (!mine) setTarget({ gi, fi });
          void dictation.toggle();
        }}
      />
    );
  };

  const save = async () => {
    if (!tpl) return;
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await api<Protocol>(`/protocols/${p.editId}`, { method: 'PATCH', body: { values } })
        : await api<Protocol>('/doctor/protocols', {
        method: 'POST',
        body: {
          patient_id: Number(p.patientId),
          branch_id: Number(p.branchId),
          record_id: p.recordId ? Number(p.recordId) : undefined,
          template_id: tpl.id,
          values,
          followup: followDays ? { days: followDays, note: followNote } : undefined,
        },
        queue: 'protocol',
      });
      if (!editing) await dropDraft(draftKey(tpl));
      if (isQueued(saved)) {
        setError(tr('Нет интернета: протокол сохранён на устройстве и будет отправлен автоматически.'));
        return;
      }
      if (editing) router.back();
      else router.replace({ pathname: '/protocol/[id]', params: { id: saved.id, patientId: p.patientId } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: tr(editing ? 'Редактирование' : tpl ? 'Заполнение протокола' : 'Выбор шаблона') }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <Screen>
          {p.patientName ? <T variant="small">Пациент: {p.patientName}</T> : null}
          {editing && !tpl ? (eq.error ? <ErrorState message={eq.error} onRetry={eq.reload} /> : <Loading text="Открываем протокол…" />) : null}
          {!tpl && !editing ? (
            <>
              {tq.loading && !tq.data ? <Loading text="Загружаем шаблоны MyDoc…" /> : null}
              {tq.error ? <ErrorState message={tq.error} onRetry={tq.reload} /> : null}
              {tq.data?.map((t) => (
                <Card key={t.id} onPress={() => void choose(t)}>
                  <T variant="h3">{t.title}</T>
                  <Row>
                    <Badge label={tr('{0} полей', t.groups.reduce((n, g) => n + g.fields.length, 0))} tone="info" />
                  </Row>
                </Card>
              ))}
            </>
          ) : tpl ? (
            <>
              <Card tone={colors.primary}>
                <T variant="h2" color="#fff">{tpl.title}</T>
                {!editing ? (
                  <Pressable onPress={() => setTpl(null)} hitSlop={8}>
                    <T variant="label" color={colors.skySoft}>Сменить шаблон</T>
                  </Pressable>
                ) : null}
              </Card>
              {restored ? <Notice icon="refresh" text="Восстановлен несохранённый черновик." /> : null}
              <Card tone={colors.primarySoft} style={{ gap: 8 }}>
                <Row gap={12}>
                  <MicButton
                    size={52}
                    state={filling ? 'busy' : target === 'all' ? dictation.state : 'idle'}
                    onPress={() => {
                      if (dictation.state !== 'idle' && target !== 'all') return;
                      if (target !== 'all') setTarget('all');
                      void dictation.toggle();
                    }}
                  />
                  <View style={{ flex: 1 }}>
                    <T variant="h3">{target === 'all' && dictation.state === 'rec' ? 'Говорите… нажмите ещё раз, чтобы закончить' : filling ? 'Раскладываем по полям…' : 'Надиктовать приём'}</T>
                    <T variant="small">Расскажите жалобы, осмотр, диагноз и назначения — ИИ заполнит поля шаблона. Микрофон у каждого поля — для точечной диктовки.</T>
                  </View>
                </Row>
                {voiceNote ? <T variant="small" color={colors.primaryDark}>{voiceNote}</T> : null}
                {dictation.error ? <T variant="small" color={colors.danger}>{dictation.error}</T> : null}
              </Card>
              {previous ? (
                <Button title={tr('Скопировать из протокола от {0}', fmtDate(previous.date))} icon="files" variant="secondary" small onPress={copyPrevious} />
              ) : null}
              {tpl.groups.map((g, gi) =>
                g.fields.length ? (
                  <Section key={`${g.num}-${gi}`} title={g.name}>
                    <Card style={{ gap: 14 }}>
                      {g.fields.map((f, fi) => (
                        <FieldEditor
                          key={fi}
                          f={f}
                          value={values[gi]?.[fi] ?? ''}
                          onChange={(v) => setValue(gi, fi, v)}
                          mic={TEXTUAL.has(f.type) && !(CHOICE.has(f.type) && f.options.length) ? micFor(gi, fi) : undefined}
                        />
                      ))}
                    </Card>
                  </Section>
                ) : null,
              )}
              {unplaced.length ? (
                <Section title={tr('Прозвучало, но не вошло: {0}', unplaced.length)}>
                  <Card tone={colors.warningSoft} style={{ gap: 6 }}>
                    <T variant="small">Эти числа есть в диктовке, но их нет в протоколе. Проверьте, нужны ли они.</T>
                    {unplaced.map((u, i) => (
                      <T key={i} variant="small">• {u}</T>
                    ))}
                  </Card>
                </Section>
              ) : null}
              {missing.length ? (
                <Section title={tr('Не заполнено: {0}', missing.length)}>
                  <Card tone={colors.warningSoft} style={{ gap: 6 }}>
                    <T variant="small">Эти поля остались без значений. Надиктуйте недостающее — ИИ заполнит только то, что вы скажете, остальное не изменится.</T>
                    {missing.map(({ gi, fi, f, g }) => (
                      <T key={`${gi}.${fi}`} variant="small">• {[g.name, f.label].filter(Boolean).join(' · ')}</T>
                    ))}
                  </Card>
                </Section>
              ) : tpl.groups.length ? (
                <Notice icon="circle-check" text="Все поля шаблона заполнены." />
              ) : null}
              {!editing ? (
                <Section title="Контрольный визит">
                  <Card style={{ gap: 10 }}>
                    <T variant="small">Пациенту придёт уведомление и напоминание за 3 дня, запись — в одно касание.</T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {[7, 14, 30, 90, 180].map((d) => (
                        <Chip key={d} label={tr('Через {0} дн.', d)} active={followDays === d} onPress={() => setFollowDays(followDays === d ? null : d)} />
                      ))}
                    </View>
                    {followDays ? <Input value={followNote} onChangeText={setFollowNote} placeholder="Комментарий для пациента (например: сдать ОАК)" /> : null}
                  </Card>
                </Section>
              ) : null}
              {error ? <Notice tone="warning" icon="alert" text={error} /> : null}
              <Button title={editing ? 'Сохранить изменения' : 'Сохранить протокол'} icon="check" loading={busy} onPress={save} />
            </>
          ) : null}
        </Screen>
      </KeyboardAvoidingView>
    </>
  );
}
