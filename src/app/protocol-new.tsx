import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { dropDraft, isQueued, loadDraft, saveDraft } from '@/lib/offline';
import { useApi } from '@/lib/auth';
import { fmtDate, matches } from '@/lib/format';
import { conclusionField, EXTRA_GROUP, type NumberCheck, type Protocol, type ProtocolField, type ProtocolTemplate, type TemplateItem } from '@/lib/types';
import { Badge, Button, Card, Chip, ErrorState, Input, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { colors } from '@/ui/theme';
import { MicButton, useDictation, type VoiceState } from '@/ui/voice';

const CHOICE = new Set(['select', 'select2', 'radio']);
const TEXTUAL = new Set(['textarea', 'input', 'text', 'mkb', 'calc', '']);
/** Вычисляемые поля MyDoc: в приложении заполняются текстом, подсказка задаёт формат. */
const CALC_HINT: Record<string, string> = {
  '13': 'дата последних месячных ДД.ММ.ГГГГ, ПДР, срок беременности',
  '3': 'длина - мм, ширина - мм, высота - мм, объем - см3',
  '17': 'длина - мм, толщина - мм, ширина - мм, объем - см3',
};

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
    // Запятая бывает и внутри варианта, поэтому сначала ищем варианты целиком (длинные — первыми), остальное — слова врача.
    let rest = value;
    const selected: string[] = [];
    for (const o of f.options.map((x) => x.trim()).filter(Boolean).sort((a, b) => b.length - a.length)) {
      const at = `, ${rest},`.indexOf(`, ${o},`);
      if (at < 0) continue;
      selected.push(o);
      rest = `${rest.slice(0, at)}${rest.slice(at + o.length)}`;
    }
    selected.push(...rest.split(',').map((s) => s.trim()).filter(Boolean));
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
        <Input value={value} onChangeText={onChange} multiline placeholder="Или введите своё значение" />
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
  const placeholder = f.type === 'mkb' ? 'Код МКБ-10 и диагноз' : f.type === 'date' ? 'ДД.ММ.ГГГГ' : f.type === 'datetime' ? 'ДД.ММ.ГГГГ ЧЧ:ММ' : f.type === 'calc' ? CALC_HINT[f.calc ?? ''] : undefined;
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

/** Спорное число: врач выбирает один из услышанных вариантов или вводит своё в поле выше. */
function CheckRow({ c, unit, onPick }: { c: NumberCheck; unit?: string; onPick: (v: string) => void }) {
  const text =
    c.kind === 'differs' ? 'Распознано по-разному — выберите верное:'
    : c.kind === 'only_second' ? 'Число расслышано только со второго раза, в протокол не внесено. Внести?'
    : 'Второе распознавание не подтвердило это число. Верно?';
  return (
    <View style={{ gap: 6, backgroundColor: colors.warningSoft, borderRadius: 12, padding: 10 }}>
      <T variant="small" color={colors.warning}>{text}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {c.options.map((o) => (
          <Chip key={o} label={[o, unit].filter(Boolean).join(' ')} onPress={() => onPick(o)} />
        ))}
      </View>
    </View>
  );
}

/** Черновик заключения от ИИ: draft — стоит в поле, offer — предложен рядом, потому что в поле уже есть текст врача. */
interface ConclusionDraft { text: string; status: 'draft' | 'offer'; stale?: boolean }

/** Заключение ИИ под полем: пометка черновика, предложение или кнопка «составить». Само поле всегда можно править. */
function ConclusionPanel({ draft, busy, error, onMake, onInsert, onAccept }: { draft: ConclusionDraft | null; busy: boolean; error: string | null; onMake: () => void; onInsert: () => void; onAccept: () => void }) {
  return (
    <View style={{ gap: 8 }}>
      {draft ? (
        <View style={{ gap: 8, backgroundColor: colors.warningSoft, borderRadius: 12, padding: 10 }}>
          <T variant="small" color={colors.warning}>
            {draft.status === 'draft' ? 'Черновик ИИ по заполненным полям. Проверьте и при необходимости исправьте текст.' : 'ИИ предлагает заключение. Ваш текст в поле не изменён.'}
          </T>
          {draft.status === 'offer' ? <T>{draft.text}</T> : null}
          {draft.stale ? <T variant="small" color={colors.warning}>Поля изменились — заключение могло устареть.</T> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {draft.status === 'draft' ? <Chip label="Верно" icon="check" onPress={onAccept} /> : <Chip label="Заменить мой текст" onPress={onInsert} />}
            {draft.status === 'offer' ? <Chip label="Скрыть" onPress={onAccept} /> : null}
          </View>
        </View>
      ) : null}
      {error ? <T variant="small" color={colors.danger}>{error}</T> : null}
      <Button title={busy ? 'Составляем заключение…' : draft ? 'Составить заново' : 'Составить заключение ИИ'} icon="refresh" variant="secondary" small loading={busy} onPress={onMake} />
    </View>
  );
}

/** Значение того же поля в прошлом протоколе: у версий одного бланка порядок полей отличается, поэтому сверяем подпись. */
function sameField(prev: Protocol, group: string, label: string, fi: number) {
  const fields = prev.groups.find((g) => g.name === group)?.fields ?? [];
  return (fields[fi]?.label === label ? fields[fi] : fields.find((f) => f.label === label))?.value;
}

export default function ProtocolNew() {
  const p = useLocalSearchParams<{ patientId: string; patientName?: string; branchId: string; recordId?: string; editId?: string }>();
  const editing = Boolean(p.editId);
  const tq = useApi<TemplateItem[]>(editing ? null : '/doctor/templates?list=1');
  const eq = useApi<Protocol>(editing ? `/protocols/${p.editId}?as=doctor` : null);
  const [tpl, setTpl] = useState<ProtocolTemplate | null>(null);
  const [search, setSearch] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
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
  // Числа, которые два распознавания услышали по-разному. Снимаются, когда врач выбрал вариант или исправил поле.
  const [checks, setChecks] = useState<NumberCheck[]>([]);
  // Заключение, составленное ИИ. Пока врач его не подтвердил и не исправил, поле помечено.
  const [concl, setConcl] = useState<ConclusionDraft | null>(null);
  const [concluding, setConcluding] = useState(false);
  const [conclError, setConclError] = useState<string | null>(null);
  const updateConcl = (t: ProtocolTemplate, next: ConclusionDraft | null) => {
    setConcl(next);
    if (!editing) void saveDraft(`${draftKey(t)}:concl`, next);
  };
  // Актуальные значения: диктовка и заключение идут несколько секунд, а врач в это время может править поля.
  const live = useRef<string[][]>([]);
  const commit = (next: string[][]) => {
    live.current = next;
    setValues(next);
  };
  const updateChecks = (t: ProtocolTemplate, next: NumberCheck[]) => {
    setChecks(next);
    if (!editing) void saveDraft(`${draftKey(t)}:checks`, next);
  };
  // Прошлые протоколы пациента — чтобы скопировать данные из предыдущего осмотра по тому же шаблону.
  const card = useApi<{ protocols: Protocol[] }>(editing ? null : `/doctor/patients/${p.patientId}`);
  const draftKey = (t: ProtocolTemplate) => `proto:${p.patientId}:${p.recordId ?? ''}:${t.id}`;

  const choose = async (t: ProtocolTemplate) => {
    setTpl(t);
    const draft = await loadDraft<string[][]>(draftKey(t));
    setRestored(Boolean(draft));
    setChecks(draft ? ((await loadDraft<NumberCheck[]>(`${draftKey(t)}:checks`)) ?? []) : []);
    setConcl(draft ? await loadDraft<ConclusionDraft>(`${draftKey(t)}:concl`) : null);
    setConclError(null);
    setUnplaced([]);
    setVoiceNote(null);
    commit(draft ?? t.groups.map((g) => g.fields.map((f) => f.value ?? '')));
  };
  /** Поля шаблона загружаются при выборе; уже открывавшийся шаблон доступен и без сети. */
  const open = async (id: string) => {
    if (opening) return;
    setOpening(id);
    setError(null);
    try {
      await choose(await api<ProtocolTemplate>(`/doctor/templates?id=${id}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOpening(null);
    }
  };
  const found = (tq.data ?? []).filter((t) => matches(`${t.title} ${t.mark ?? ''}`, search));
  const previous = tpl && !editing ? (card.data?.protocols ?? []).find((x) => x.title === tpl.title) : undefined;
  const copyPrevious = () => {
    if (!tpl || !previous) return;
    commit(tpl.groups.map((g) => g.fields.map((f, fi) => sameField(previous, g.name, f.label, fi) || f.value || '')));
    updateConcl(tpl, null);
  };
  // Редактирование: структура и значения — из сохранённого протокола.
  useEffect(() => {
    if (!eq.data || tpl) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- инициализация формы данными протокола
    setTpl({ id: eq.data.id, title: eq.data.title, groups: eq.data.groups, usage: 0 });
    live.current = eq.data.groups.map((g) => g.fields.map((f) => f.value ?? ''));
    setValues(live.current);
  }, [eq.data, tpl]);

  /**
   * Поле для заключения; если в бланке исследования его нет — «Дополнительные данные». На приёмах врачей
   * (терапевт, педиатр…) заключение не составляем: по жалобам это был бы диагноз.
   */
  const conclAt = (t: ProtocolTemplate) => {
    const found = conclusionField(t.groups);
    if (found) return { ...found, shared: false };
    if (!/узи|ультразв|ультрасон|эхо|скрининг|допплер|экг|электрокард/i.test(t.title)) return null;
    const gi = t.groups.findIndex((g) => g.name === EXTRA_GROUP);
    return gi >= 0 ? { gi, fi: 0, shared: true } : null;
  };

  const setValue = (gi: number, fi: number, v: string) => {
    const next = live.current.map((row, i) => (i === gi ? row.map((x, j) => (j === fi ? v : x)) : row));
    commit(next);
    if (!tpl) return;
    // Автосохранение черновика на устройстве — ничего не потеряется без сети или при закрытии.
    if (!editing) void saveDraft(draftKey(tpl), next);
    if (!concl) return;
    const at = conclAt(tpl);
    // Врач исправил заключение — теперь это его текст. Исправил другое поле — заключение могло устареть.
    if (at?.gi === gi && at.fi === fi) updateConcl(tpl, null);
    else if (!concl.stale) updateConcl(tpl, { ...concl, stale: true });
  };

  /** Вписать заключение в поле. В общем поле «Дополнительные данные» остальной текст сохраняется. */
  const putConclusion = (t: ProtocolTemplate, text: string, prev: string | null) => {
    const at = conclAt(t);
    if (!at) return;
    const cur = (live.current[at.gi]?.[at.fi] ?? '').trim();
    const line = at.shared ? `${tr('Заключение')}: ${text}` : text;
    const old = at.shared ? `${tr('Заключение')}: ${prev}` : prev;
    const value = !at.shared ? line : prev && old && cur.includes(old) ? cur.replace(old, () => line) : cur ? `${cur}\n${line}` : line;
    const next = live.current.map((row, i) => (i === at.gi ? row.map((x, j) => (j === at.fi ? value : x)) : row));
    commit(next);
    if (!editing) void saveDraft(draftKey(t), next);
    updateConcl(t, { text, status: 'draft' });
  };

  /** Черновик заключения по заполненным полям. Текст врача не заменяется: рядом появляется предложение. */
  const conclude = async (t: ProtocolTemplate, doubtful: NumberCheck[], auto: boolean) => {
    const at = conclAt(t);
    if (!at) return;
    const prev = concl?.status === 'draft' ? concl.text : null;
    const free = () => {
      const cur = (live.current[at.gi]?.[at.fi] ?? '').trim();
      return at.shared || !cur || cur === prev || (!editing && cur === (t.groups[at.gi].fields[at.fi].value ?? '').trim());
    };
    // Врач продиктовал или написал заключение сам — без его просьбы ничего не предлагаем.
    if (auto && !free()) return;
    const skip = new Set(doubtful.map((c) => c.key));
    const fields = t.groups.flatMap((g, gi) =>
      g.fields.flatMap((f, fi) => {
        const value = (live.current[gi]?.[fi] ?? '').trim();
        if (!value || (gi === at.gi && fi === at.fi && !at.shared) || skip.has(`${gi}.${fi}`)) return [];
        return [{ key: `${gi}.${fi}`, label: [g.name, f.label].filter(Boolean).join(' / '), value: at.shared && prev && gi === at.gi ? value.replace(`${tr('Заключение')}: ${prev}`, '') : value, unit: f.unit }];
      }),
    );
    if (!fields.length) return;
    const f = t.groups[at.gi].fields[at.fi];
    setConcluding(true);
    setConclError(null);
    const before = JSON.stringify(live.current);
    try {
      const { conclusion } = await api<{ conclusion: { text: string } | null }>('/ai/conclude', {
        method: 'POST',
        body: { title: t.title, fields, target: at.shared ? { label: 'Заключение', type: 'textarea', options: [] } : { label: f.label || t.groups[at.gi].name, type: f.type, options: f.options } },
      });
      if (!conclusion) setConclError(tr('Данных для заключения пока недостаточно.'));
      else {
        const stale = JSON.stringify(live.current) !== before;
        if (free()) {
          putConclusion(t, conclusion.text, prev);
          if (stale) updateConcl(t, { text: conclusion.text, status: 'draft', stale });
        } else updateConcl(t, { text: conclusion.text, status: 'offer', stale });
      }
    } catch (e) {
      setConclError((e as Error).message);
    } finally {
      setConcluding(false);
    }
  };

  /** Врач сам изменил поле или выбрал вариант — вопрос по этому числу закрыт. */
  const editValue = (gi: number, fi: number, v: string) => {
    setValue(gi, fi, v);
    if (tpl && checks.some((c) => c.key === `${gi}.${fi}`)) updateChecks(tpl, checks.filter((c) => c.key !== `${gi}.${fi}`));
  };

  const onDictated = async (text: string, alt: string | null) => {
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
              template: f.type === 'calc' ? CALC_HINT[f.calc ?? ''] : f.template,
            })),
      );
      const r = await api<{ values: Record<string, string>; extra?: string; discarded?: string[]; unplaced?: string[]; checks?: NumberCheck[] | null }>('/ai/fill', { method: 'POST', body: { text, alt, fields } });
      const keys = Object.keys(r.values);
      const extraGi = tpl.groups.findIndex((g) => g.name === EXTRA_GROUP);
      const next = live.current.map((row, gi) => row.map((v, fi) => r.values[`${gi}.${fi}`] ?? v));
      // Сведения, которым нет поля в шаблоне, дописываются в «Дополнительные данные».
      if (r.extra && extraGi >= 0 && next[extraGi]) {
        const cur = (next[extraGi][0] ?? '').trim();
        next[extraGi] = [cur ? `${cur}\n${r.extra}` : r.extra, ...next[extraGi].slice(1)];
      }
      commit(next);
      if (!editing) void saveDraft(draftKey(tpl), next);
      // Врач продиктовал заключение сам — в поле теперь его слова, а не черновик ИИ.
      const at = conclAt(tpl);
      if (at && `${at.gi}.${at.fi}` in r.values) updateConcl(tpl, null);
      const parts = [
        keys.length ? tr('Заполнено полей по диктовке: {0}.', keys.length) : tr('Не удалось разобрать диктовку по полям — попробуйте подробнее.'),
        r.extra ? tr('Сведения без поля в шаблоне — в «Дополнительных данных».') : '',
        r.discarded?.length ? tr('Отсеяно посторонних фраз: {0}.', r.discarded.length) : '',
        r.checks?.length ? tr('Спорных чисел: {0} — отмечены у полей.', r.checks.length) : '',
        keys.length && !r.checks ? tr('Сверить числа вторым распознаванием не удалось.') : '',
        keys.length ? tr('Проверьте перед сохранением.') : '',
      ];
      setVoiceNote(parts.filter(Boolean).join(' '));
      setUnplaced(r.unplaced ?? []);
      // Поля, которых новая диктовка не касалась, сохраняют прежние отметки.
      const touched = new Set([...keys, ...(r.checks ?? []).map((c) => c.key)]);
      const nextChecks = [
        ...checks.filter((c) => !touched.has(c.key)),
        // Второе распознавание не предлагает заменить то, что врач уже заполнил сам.
        ...(r.checks ?? []).filter((c) => c.kind !== 'only_second' || !(values[Number(c.key.split('.')[0])]?.[Number(c.key.split('.')[1])] ?? '').trim()),
      ];
      updateChecks(tpl, nextChecks);
      if (keys.length || r.extra) void conclude(tpl, nextChecks, true);
    } catch (e) {
      setVoiceNote((e as Error).message);
    } finally {
      setFilling(false);
      setTarget(null);
    }
  };
  const dictation = useDictation((text, alt) => void onDictated(text, alt), target === 'all');
  // Незаполненные поля — выводятся в конце протокола, чтобы врач ничего не пропустил.
  const missing = tpl
    ? tpl.groups.flatMap((g, gi) =>
        g.name === EXTRA_GROUP ? [] : g.fields.map((f, fi) => ({ gi, fi, f, g })).filter(({ gi: a, fi: b }) => !(values[a]?.[b] ?? '').trim()),
      )
    : [];
  const conclKey = tpl ? conclAt(tpl) : null;
  const conclPanel = tpl && conclKey ? (
    <ConclusionPanel
      draft={concl}
      busy={concluding}
      error={conclError}
      onMake={() => void conclude(tpl, checks, false)}
      onInsert={() => concl && putConclusion(tpl, concl.text, null)}
      onAccept={() => updateConcl(tpl, null)}
    />
  ) : null;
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
      if (!editing) {
        await dropDraft(draftKey(tpl));
        await dropDraft(`${draftKey(tpl)}:checks`);
        await dropDraft(`${draftKey(tpl)}:concl`);
      }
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
              {tq.data ? <Input icon="search" value={search} onChangeText={setSearch} placeholder="Поиск: почки, скрининг, щитовидная" autoCorrect={false} /> : null}
              {error ? <Notice tone="warning" icon="alert" text={error} /> : null}
              {found.map((t) => (
                <Card key={t.id} onPress={() => void open(t.id)}>
                  <T variant="h3">{t.title}</T>
                  <Row>
                    <Badge label={tr('{0} полей', t.fields)} tone="info" />
                    {t.mark ? <Badge label={t.mark} tone="success" /> : null}
                    {opening === t.id ? <T variant="small">Открываем…</T> : null}
                  </Row>
                </Card>
              ))}
              {tq.data && !found.length ? <T variant="small">Шаблон не найден. Измените запрос.</T> : null}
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
                    <T variant="small">Расскажите жалобы, осмотр, диагноз и назначения — ИИ заполнит поля шаблона и составит черновик заключения. Микрофон у каждого поля — для точечной диктовки.</T>
                  </View>
                </Row>
                {voiceNote ? <T variant="small" color={colors.primaryDark}>{voiceNote}</T> : null}
                {dictation.error ? <T variant="small" color={colors.danger}>{dictation.error}</T> : null}
                {dictation.retry ? <Button title="Отправить запись ещё раз" icon="refresh" variant="secondary" small onPress={dictation.retry} /> : null}
              </Card>
              {previous ? (
                <Button title={tr('Скопировать из протокола от {0}', fmtDate(previous.date))} icon="files" variant="secondary" small onPress={copyPrevious} />
              ) : null}
              {tpl.groups.map((g, gi) =>
                g.fields.length ? (
                  <Section key={`${g.num}-${gi}`} title={g.name}>
                    <Card style={{ gap: 14 }}>
                      {g.fields.map((f, fi) => {
                        const check = checks.find((c) => c.key === `${gi}.${fi}`);
                        return (
                          <View key={fi} style={{ gap: 8 }}>
                            <FieldEditor
                              f={f}
                              value={values[gi]?.[fi] ?? ''}
                              onChange={(v) => editValue(gi, fi, v)}
                              mic={TEXTUAL.has(f.type) && !(CHOICE.has(f.type) && f.options.length) ? micFor(gi, fi) : undefined}
                            />
                            {check ? <CheckRow c={check} unit={f.unit} onPick={(v) => editValue(gi, fi, v)} /> : null}
                            {conclKey?.gi === gi && conclKey.fi === fi ? conclPanel : null}
                          </View>
                        );
                      })}
                    </Card>
                  </Section>
                ) : null,
              )}
              {unplaced.length ? (
                <Section title={tr('Прозвучало, но не вошло: {0}', unplaced.length)}>
                  <Card tone={colors.warningSoft} style={{ gap: 6 }}>
                    <T variant="small">Это есть в диктовке, но не попало в протокол. Проверьте, нужно ли это.</T>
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
              {checks.length ? (
                <Section title={tr('Спорные числа: {0}', checks.length)}>
                  <Card style={{ gap: 14 }}>
                    <T variant="small">Запись распознана дважды, и эти числа не совпали. Проверьте их по аппарату или записи до сохранения.</T>
                    {checks.map((c) => {
                      const [gi, fi] = c.key.split('.').map(Number);
                      const f = tpl.groups[gi]?.fields[fi];
                      return f ? (
                        <View key={c.key} style={{ gap: 6 }}>
                          <T variant="label">{[tpl.groups[gi].name, f.label].filter(Boolean).join(' · ')}</T>
                          <CheckRow c={c} unit={f.unit} onPick={(v) => editValue(gi, fi, v)} />
                        </View>
                      ) : null;
                    })}
                  </Card>
                </Section>
              ) : null}
              {concl?.status === 'draft' ? <Notice tone="warning" icon="alert" text="Заключение составил ИИ. Проверьте его перед сохранением." /> : null}
              {error ? <Notice tone="warning" icon="alert" text={error} /> : null}
              <Button title={editing ? 'Сохранить изменения' : 'Сохранить протокол'} icon="check" loading={busy} onPress={save} />
            </>
          ) : null}
        </Screen>
      </KeyboardAvoidingView>
    </>
  );
}
