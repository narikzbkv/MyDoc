import { View } from 'react-native';

import { fmtDate, fmtDateShort, initials, money, weekday } from '@/lib/format';
import type { Appointment, Clinic, Protocol } from '@/lib/types';

import { Badge, Card, Chip, InfoLine, Ionicons, Row, ScrollChips, T } from './components';
import { colors } from './theme';

export function statusTone(a: Appointment): 'info' | 'success' | 'warning' | 'danger' | 'neutral' {
  if (a.cancelled) return 'danger';
  if (a.status === 2) return 'success';
  if (a.status === 3) return 'danger';
  if (a.status === 4 || a.status === 5) return 'success';
  return 'warning';
}

export function ClinicSwitcher({ clinics, selectedId, onSelect }: { clinics: Clinic[]; selectedId?: number; onSelect: (id: number) => void }) {
  if (!clinics.length) return null;
  return (
    <ScrollChips>
      {clinics.map((c) => (
        <Chip key={c.id} label={c.name} icon="business-outline" active={c.id === selectedId} onPress={() => onSelect(c.id)} />
      ))}
    </ScrollChips>
  );
}

function DateBox({ date, muted }: { date: string; muted?: boolean }) {
  const [, , d] = date.split('-');
  return (
    <View
      style={{
        width: 54,
        paddingVertical: 8,
        borderRadius: 12,
        alignItems: 'center',
        backgroundColor: muted ? '#EEF1F6' : colors.roseSoft,
      }}
    >
      <T variant="h2" color={muted ? colors.muted : colors.navy}>{Number(d)}</T>
      <T variant="small" color={muted ? colors.muted : colors.navy}>{fmtDateShort(date).split(' ')[1]}</T>
    </View>
  );
}

export function AppointmentCard({ a, onPress, showPatient }: { a: Appointment; onPress?: () => void; showPatient?: boolean }) {
  return (
    <Card onPress={onPress}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <DateBox date={a.date} muted={!a.upcoming} />
        <View style={{ flex: 1, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3">
              {a.timeFrom}–{a.timeTo} · {weekday(a.date)}
            </T>
            <Badge label={a.statusLabel} tone={statusTone(a)} />
          </Row>
          <T numberOfLines={2}>{a.services.map((s) => s.name).join(', ')}</T>
          {showPatient ? (
            <InfoLine icon="person-outline" text={a.patientName ?? `Пациент #${a.patientId}`} color={colors.text} />
          ) : (
            <InfoLine icon="medkit-outline" text={`${a.doctorName}${a.doctorPosition ? ` · ${a.doctorPosition}` : ''}`} />
          )}
          <InfoLine icon="business-outline" text={`${a.branchName} · ${money(a.totalCost)}`} />
        </View>
      </Row>
    </Card>
  );
}

export function ProtocolCard({ p, onPress }: { p: Protocol; onPress?: () => void }) {
  return (
    <Card onPress={onPress}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="document-text-outline" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="h3" numberOfLines={2}>{p.title}</T>
          <T variant="small">{fmtDate(p.date)} · {p.doctorName}</T>
          <Row>
            <Badge label={p.branchName} tone="neutral" />
            {p.source === 'app' ? <Badge label="Из приложения" tone="warning" /> : null}
          </Row>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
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
            <T variant="h3" color={colors.navy}>{g.name}</T>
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

export function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
      <T variant="h3" color="#fff">{initials(name)}</T>
    </View>
  );
}
