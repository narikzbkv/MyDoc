import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useApi, useAuth, useClinics } from '@/lib/auth';
import { tr } from '@/lib/i18n';
import type { Role } from '@/lib/types';

import { Icon, Loading, OfflineBanner, Sheet, T, type IconName } from './components';
import { colors, fonts, radius } from './theme';

/** Треугольная стрелка вниз — как у выпадающего списка. */
function Caret() {
  return <View style={st.caret} />;
}

function HeaderIcon({ icon, count, onPress, label }: { icon: IconName; count?: number; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} style={({ pressed }) => [st.iconBtn, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} size={22} color={colors.primary} />
      {count ? (
        <View style={st.badge}>
          <Text style={st.badgeText}>{count > 9 ? '9+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Единая шапка кабинета: выбор филиала (единственный переключатель клиники в приложении),
 * справа — чаты и уведомления.
 */
export function AppHeader({ role, title }: { role: Role; title?: string }) {
  const clinics = useClinics(role);
  const { clinicId } = useAuth();
  const [open, setOpen] = useState(false);
  const [about, setAbout] = useState(false);
  const branch = clinics.selected;
  const counts = useApi<{ unread: number; chatUnread: number }>(
    branch ? `/notifications?role=${role}&count=1&branch_id=${branch.id}` : null,
    { refetchOnFocus: true },
  );
  void clinicId;
  // «О клинике»: реквизиты филиала (/branches/{id}) и врачи (/compilereviews).
  const info = useApi<{ legalName: string; director: string; bin: string; staff: { id: number; fullname: string; position: string }[] }>(
    open && about && branch ? `/clinic/${branch.id}` : null,
  );

  return (
    <View>
    <View style={st.wrap}>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [st.branch, pressed && { opacity: 0.8 }]} accessibilityLabel="Выбрать филиал">
        <View style={st.branchIcon}>
          <Icon name="hospital" size={18} color="#fff" />
        </View>
        <View style={{ flexShrink: 1 }}>
          <T variant="caption" color={colors.muted}>{title ?? (role === 'doctor' ? 'КАБИНЕТ ВРАЧА' : 'ФИЛИАЛ')}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={st.branchName} numberOfLines={1}>{branch?.name ?? tr(clinics.loading ? 'Загрузка…' : 'Нет клиник')}</Text>
            <Caret />
          </View>
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <HeaderIcon icon="chat" label="Чаты" count={counts.data?.chatUnread} onPress={() => router.push('/chats')} />
        <HeaderIcon icon="bell" label="Уведомления" count={counts.data?.unread} onPress={() => router.push('/notifications')} />
      </View>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Выберите филиал">
        <T variant="small">
          {role === 'doctor'
            ? 'Показаны только клиники, в которых у вас есть права в MyDoc.'
            : 'Записи, медкарта, платежи и бонусы разных клиник не смешиваются.'}
        </T>
        {clinics.loading ? <Loading compact /> : null}
        {clinics.list.map((c) => {
          const on = c.id === branch?.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                clinics.select(c.id);
                setOpen(false);
              }}
              style={[st.option, on && { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}
            >
              <View style={[st.radio, on && { borderColor: colors.primary }]}>{on ? <View style={st.radioDot} /> : null}</View>
              <View style={{ flex: 1 }}>
                <T variant="h3">{c.name}</T>
                <T variant="small">{c.legalName}</T>
              </View>
              {role === 'patient' && c.hasRecords ? <Icon name="circle-check" size={20} color={colors.success} /> : null}
            </Pressable>
          );
        })}
        {branch ? (
          <Pressable onPress={() => setAbout(!about)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
            <Icon name="info" size={18} color={colors.primary} />
            <T variant="label" color={colors.primary}>{about ? 'Скрыть информацию' : `О клинике «${branch.name}»`}</T>
          </Pressable>
        ) : null}
        {about && info.loading ? <Loading compact /> : null}
        {about && info.data ? (
          <View style={{ gap: 6, backgroundColor: colors.surface, borderRadius: radius.md, padding: 14 }}>
            <T variant="small">{info.data.legalName}</T>
            <T variant="small">Руководитель: {info.data.director || '—'}</T>
            <T variant="small">БИН: {info.data.bin || '—'}</T>
            <T variant="label" color={colors.text} style={{ marginTop: 4 }}>Врачи ({info.data.staff.length})</T>
            {info.data.staff.map((d) => (
              <T key={d.id} variant="small" numberOfLines={1}>• {d.fullname} — {d.position}</T>
            ))}
          </View>
        ) : null}
      </Sheet>
    </View>
    <OfflineBanner />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, gap: 12 },
  branch: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  branchIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  branchName: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink, flexShrink: 1 },
  caret: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: colors.primary,
    marginTop: 2,
  },
  iconBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(203,218,241,0.8)' },
  badge: { position: 'absolute', top: 4, right: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: colors.surface },
  badgeText: { color: '#fff', fontFamily: fonts.bold, fontSize: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
});
