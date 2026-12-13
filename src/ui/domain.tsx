import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, Text, View } from 'react-native';

import { fmtDate, fmtDateShort, initials, money, weekday } from '@/lib/format';
import type { Appointment, Protocol } from '@/lib/types';

import { Badge, Card, Icon, IconBubble, InfoLine, Row, T } from './components';
import { categoryIcon } from './icons';
import { colors, fonts } from './theme';
import { tr } from '@/lib/i18n';

export function statusTone(a: Appointment): 'info' | 'success' | 'warning' | 'danger' | 'neutral' {
  if (a.cancelled) return 'danger';
  if (a.status === 2) return 'success';
  if (a.status === 3) return 'danger';
  if (a.status === 4 || a.status === 5) return 'success';
  return 'warning';
}

function DateBox({ date, muted }: { date: string; muted?: boolean }) {
  const [, , d] = date.split('-');
  return (
    <View style={{ width: 58, paddingVertical: 9, borderRadius: 18, alignItems: 'center', backgroundColor: muted ? colors.bgDeep : colors.primarySoft }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 24, color: muted ? colors.muted : colors.primary, lineHeight: 28 }}>{Number(d)}</Text>
      <T variant="caption" color={muted ? colors.muted : colors.primary}>{fmtDateShort(date).split(' ')[1]?.toUpperCase()}</T>
    </View>
  );
}

const words = (t: string) => new Set(t.toLowerCase().replace(/[^а-яёa-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3).map((w) => w.slice(0, 6)));

/**
 * Протоколы и документы приёма. В MyDoc у осмотра нет ссылки на запись, поэтому сопоставляем
 * по филиалу и дате: сначала тот же врач, затем совпадение названия с услугой, иначе — первый визит дня.
 */
export function assignDocs(visits: Appointment[], protocols: Protocol[] | null | undefined) {
  const map = new Map<number, Protocol[]>();
  const live = visits.filter((v) => !v.cancelled);
  for (const p of protocols ?? []) {
    let target = p.recordId ? live.find((v) => v.id === p.recordId) : undefined;
    if (!target) {
      const day = live.filter((v) => v.branchId === p.branchId && v.date === p.date);
      const tw = words(p.title);
      const score = (v: Appointment) =>
        (v.doctorId === p.doctorId ? 100 : 0) + [...words(v.services.map((x) => x.name).join(' '))].filter((w) => tw.has(w)).length;
      target = [...day].sort((a, b) => score(b) - score(a) || a.start - b.start)[0];
    }
    if (target) map.set(target.id, [...(map.get(target.id) ?? []), p]);
  }
  return map;
}

export function AppointmentCard({
  a,
  onPress,
  showPatient,
  tags,
  docs,
  onDoc,
}: {
  a: Appointment;
  onPress?: () => void;
  showPatient?: boolean;
  tags?: { label: string; tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'sky' }[];
  docs?: Protocol[];
  onDoc?: (p: Protocol) => void;
}) {
  return (
    <Card onPress={onPress}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <DateBox date={a.date} muted={!a.upcoming} />
        <View style={{ flex: 1, gap: 5 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3">
              {a.timeFrom}–{a.timeTo} · {weekday(a.date)}
            </T>
            <Badge label={a.statusLabel} tone={statusTone(a)} />
          </Row>
          <T numberOfLines={2}>{a.services.map((s) => s.name).join(', ')}</T>
          {showPatient ? (
            <InfoLine icon="user" text={a.patientName ?? `Пациент #${a.patientId}`} color={colors.text} />
          ) : (
            <InfoLine icon="stethoscope" text={`${a.doctorName}${a.doctorPosition ? ` · ${a.doctorPosition}` : ''}`} />
          )}
          {!showPatient && a.patientName ? <InfoLine icon="users" text={`Пациент: ${a.patientName}`} /> : null}
          <InfoLine icon="wallet" text={money(a.totalCost)} />
          {docs?.length ? (
            <View style={{ gap: 6, marginTop: 2 }}>
              {docs.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => onDoc?.(p)}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.primarySoft, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 }, pressed && { opacity: 0.8 }]}
                >
                  <Icon name="file" size={18} color={colors.primary} />
                  <T variant="label" color={colors.primaryDark} numberOfLines={1} style={{ flex: 1 }}>{p.title}</T>
                  <T variant="caption" color={colors.primary}>PDF</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {tags?.length ? (
            <Row style={{ flexWrap: 'wrap', gap: 6 }}>
              {tags.map((t) => (
                <Badge key={t.label} label={t.label} tone={t.tone} />
              ))}
            </Row>
          ) : null}
        </View>
      </Row>
    </Card>
  );
}

/** Крупная карточка ближайшего приёма на градиенте. */
export function NextVisitCard({ a, onPress, hint }: { a: Appointment; onPress: () => void; hint?: string }) {
  return (
    <Card onPress={onPress} style={{ padding: 0, overflow: 'hidden', borderWidth: 0 }}>
      <LinearGradient colors={['#1D4BD6', '#3D8CF0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 18, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="caption" color="rgba(255,255,255,0.75)">БЛИЖАЙШИЙ ПРИЁМ</T>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
            <T variant="caption" color="#fff">{tr(a.statusLabel).toUpperCase()}</T>
          </View>
        </Row>
        <Row gap={14}>
          <View style={{ alignItems: 'center' }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 40, color: '#fff', lineHeight: 44 }}>{Number(a.date.split('-')[2])}</Text>
            <T variant="caption" color="rgba(255,255,255,0.8)">{fmtDateShort(a.date).split(' ')[1]?.toUpperCase()}</T>
          </View>
          <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.25)' }} />
          <View style={{ flex: 1, gap: 3 }}>
            <T variant="h3" color="#fff">{weekday(a.date)}, {a.timeFrom}</T>
            <T color="rgba(255,255,255,0.92)" numberOfLines={2}>{a.services.map((s) => s.name).join(', ')}</T>
            <T variant="small" color="rgba(255,255,255,0.8)">{a.doctorName}</T>
          </View>
        </Row>
        {hint ? (
          <Row gap={8} style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 14, padding: 10 }}>
            <Icon name="list-checks" size={18} color="#fff" />
            <T variant="small" color="#fff" style={{ flex: 1 }}>{hint}</T>
          </Row>
        ) : null}
      </LinearGradient>
    </Card>
  );
}

export function ProtocolCard({ p, onPress }: { p: Protocol; onPress?: () => void }) {
  return (
    <Card onPress={onPress}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <IconBubble name={/анализ|лаборат/i.test(p.title) ? 'test-tubes' : categoryIcon(p.title) === 'hospital' ? 'file' : categoryIcon(p.title)} size={44} bg={colors.skySoft} color="#0B7DB8" />
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="h3" numberOfLines={2}>{p.title}</T>
          <T variant="small">{fmtDate(p.date)} · {p.doctorName}</T>
          <Row>
            <Badge label={p.branchName} tone="neutral" />
            {p.source === 'app' ? <Badge label="Из приложения" tone="sky" /> : null}
          </Row>
        </View>
        <Icon name="chevron-right" size={20} color={colors.faint} />
      </Row>
    </Card>
  );
}

export function ProtocolView({ p }: { p: Protocol }) {
  return (
    <View style={{ gap: 12 }}>
      {p.groups.map((g, gi) => {
        const filled = g.fields.filter((f) => f.value && f.value.trim());
        if (gi === 0 && !filled.length) return null;
        return (
          <Card key={`${g.num}-${gi}`}>
            <T variant="h2" color={colors.primaryDark}>{g.name}</T>
            {filled.length ? (
              filled.map((f, i) => (
                <View key={i} style={{ gap: 2, paddingTop: 4 }}>
                  {f.label ? <T variant="label">{f.label}</T> : null}
                  <T>
                    {f.value}
                    {f.type === 'numbers' && f.unit ? ` ${f.unit}` : ''}
                  </T>
                </View>
              ))
            ) : (
              <T variant="small">Нет данных</T>
            )}
          </Card>
        );
      })}
    </View>
  );
}

export function Avatar({ name, size = 48, light }: { name: string; size?: number; light?: boolean }) {
  return (
    <LinearGradient
      colors={light ? ['rgba(255,255,255,0.35)', 'rgba(255,255,255,0.15)'] : ['#2457E6', '#3FB2F0']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: size * 0.36, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontFamily: fonts.bold, color: '#fff', fontSize: size * 0.36 }}>{initials(name)}</Text>
    </LinearGradient>
  );
}
