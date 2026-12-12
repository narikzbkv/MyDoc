import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { useApi } from '@/lib/auth';
import type { Protocol, ProtocolField, ProtocolTemplate } from '@/lib/types';
import { Badge, Button, Card, Chip, ErrorState, Input, Loading, Notice, Row, Screen, Section, T } from '@/ui/components';
import { colors } from '@/ui/theme';

const CHOICE = new Set(['select', 'select2', 'radio']);

function FieldEditor({ f, value, onChange }: { f: ProtocolField; value: string; onChange: (v: string) => void }) {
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
            <Chip key={o} label={o} icon={selected.includes(o.trim()) ? 'checkbox' : 'square-outline'} active={selected.includes(o.trim())} onPress={() => toggle(o)} />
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
  return <Input label={f.label || undefined} value={value} onChangeText={onChange} multiline={multiline} placeholder={placeholder} />;
}

export default function ProtocolNew() {
  const p = useLocalSearchParams<{ patientId: string; patientName?: string; branchId: string; recordId?: string }>();
  const tq = useApi<ProtocolTemplate[]>('/doctor/templates');
  const [tpl, setTpl] = useState<ProtocolTemplate | null>(null);
  const [values, setValues] = useState<string[][]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (t: ProtocolTemplate) => {
    setTpl(t);
    setValues(t.groups.map((g) => g.fields.map((f) => f.value ?? '')));
  };
  const setValue = (gi: number, fi: number, v: string) =>
    setValues((prev) => prev.map((row, i) => (i === gi ? row.map((x, j) => (j === fi ? v : x)) : row)));

  const save = async () => {
    if (!tpl) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api<Protocol>('/doctor/protocols', {
        method: 'POST',
        body: {
          patient_id: Number(p.patientId),
          branch_id: Number(p.branchId),
          record_id: p.recordId ? Number(p.recordId) : undefined,
          template_id: tpl.id,
          values,
        },
      });
      router.replace({ pathname: '/protocol/[id]', params: { id: saved.id, patientId: p.patientId } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: tpl ? 'Заполнение протокола' : 'Выбор шаблона' }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <Screen>
          {p.patientName ? <T variant="small">Пациент: {p.patientName}</T> : null}
          {!tpl ? (
            <>
              {tq.loading && !tq.data ? <Loading text="Загружаем шаблоны MyDoc…" /> : null}
              {tq.error ? <ErrorState message={tq.error} onRetry={tq.reload} /> : null}
              {tq.data?.map((t) => (
                <Card key={t.id} onPress={() => choose(t)}>
                  <T variant="h3">{t.title}</T>
                  <Row>
                    <Badge label={`${t.groups.reduce((n, g) => n + g.fields.length, 0)} полей`} tone="info" />
                  </Row>
                </Card>
              ))}
            </>
          ) : (
            <>
              <Card style={{ backgroundColor: colors.navy }}>
                <T variant="h3" color="#fff">{tpl.title}</T>
                <Pressable onPress={() => setTpl(null)} hitSlop={8}>
                  <T variant="small" color={colors.rose}>Сменить шаблон</T>
                </Pressable>
              </Card>
              {tpl.groups.map((g, gi) =>
                g.fields.length ? (
                  <Section key={`${g.num}-${gi}`} title={g.name}>
                    <Card style={{ gap: 14 }}>
                      {g.fields.map((f, fi) => (
                        <FieldEditor key={fi} f={f} value={values[gi]?.[fi] ?? ''} onChange={(v) => setValue(gi, fi, v)} />
                      ))}
                    </Card>
                  </Section>
                ) : null,
              )}
              <Notice tone="warning" text="Метода записи осмотра в API MyDoc пока нет: протокол сохранится в приложении в формате MyDoc и будет виден вам и пациенту." />
              {error ? <Notice tone="warning" icon="alert-circle-outline" text={error} /> : null}
              <Button title="Сохранить протокол" icon="save-outline" loading={busy} onPress={save} />
            </>
          )}
        </Screen>
      </KeyboardAvoidingView>
    </>
  );
}
