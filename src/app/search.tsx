import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useApi, useClinics } from '@/lib/auth';
import { fmtDate, money } from '@/lib/format';
import type { Appointment, Protocol } from '@/lib/types';
import type { Catalog } from '@/ui/catalog';
import { Chip, Empty, Icon, IconBubble, Loading, Row, ScrollChips, T, type IconName } from '@/ui/components';
import { categoryIcon } from '@/ui/icons';
import { colors, fonts, radius } from '@/ui/theme';
import { tr } from '@/lib/i18n';

interface Doctor { id: number; fullname: string; position: string; rating: number | null }
interface Hit { key: string; icon: IconName; title: string; sub: string; onPress: () => void }

const SECTIONS: { title: string; words: string; icon: IconName; path: string }[] = [
  { title: 'Мои записи', words: 'записи приём визит история отмена перенос', icon: 'calendar', path: '/patient/appointments' },
  { title: 'Медкарта', words: 'медкарта заключения протоколы документы анализы', icon: 'folder-heart', path: '/patient/records' },
  { title: 'Финансы и бонусы', words: 'финансы оплата платежи чеки бонусы долг kaspi', icon: 'wallet', path: '/patient/finance' },
  { title: 'Чаты и поддержка', words: 'чат поддержка врач сообщение помощь', icon: 'chat', path: '/chats' },
  { title: 'Уведомления', words: 'уведомления напоминания', icon: 'bell', path: '/notifications' },
  { title: 'Профиль и безопасность', words: 'профиль данные адрес email код face id выход семья', icon: 'user', path: '/patient/profile' },
];
const SUGGEST = ['УЗИ', 'Анализы', 'Терапевт', 'Гинеколог', 'Педиатр', 'Кардиолог'];

export default function Search() {
  const [q, setQ] = useState('');
  const clinics = useClinics('patient');
  const b = clinics.selected;
  const catalog = useApi<Catalog>(b ? `/catalog?branch_id=${b.id}` : null);
  const doctors = useApi<Doctor[]>(b ? `/doctors?branch_id=${b.id}` : null);
  const appts = useApi<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments');
  const protocols = useApi<Protocol[]>('/patient/protocols');

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (term.length < 2 || !b) return [];
    const has = (...s: (string | undefined)[]) => s.some((x) => x?.toLowerCase().includes(term));
    const out: { title: string; hits: Hit[] }[] = [];

    const services: Hit[] = [];
    for (const c of catalog.data?.categories ?? []) {
      for (const s of c.services) {
        if (has(s.name, c.name, s.description)) {
          services.push({
            key: `s${s.id}`,
            icon: categoryIcon(c.name),
            title: s.name,
            sub: `${c.name} · ${s.costFrom ? 'от ' : ''}${money(s.cost)} · ${s.durationMin} мин`,
            onPress: () => router.push({ pathname: '/book', params: { branchId: String(b.id), serviceId: String(s.id), serviceName: s.name } }),
          });
        }
      }
    }
    if (services.length) out.push({ title: 'Услуги', hits: services.slice(0, 12) });

    const docs = (doctors.data ?? []).filter((d) => has(d.fullname, d.position)).map<Hit>((d) => ({
      key: `d${d.id}`,
      icon: 'stethoscope',
      title: d.fullname,
      sub: d.position || 'Врач',
      onPress: () => router.push({ pathname: '/book', params: { branchId: String(b.id), staffId: String(d.id), staffName: d.fullname } }),
    }));
    if (docs.length) out.push({ title: 'Врачи', hits: docs });

    const all = [...(appts.data?.upcoming ?? []), ...(appts.data?.past ?? [])].filter((a) => a.branchId === b.id);
    const visits = all.filter((a) => has(a.doctorName, a.doctorPosition, ...a.services.map((s) => s.name))).map<Hit>((a) => ({
      key: `a${a.id}`,
      icon: a.upcoming ? 'calendar-clock' : 'calendar-check',
      title: a.services.map((s) => s.name).join(', '),
      sub: `${fmtDate(a.date)}, ${a.timeFrom} · ${a.doctorName}`,
      onPress: () => router.push(`/appointment/${a.id}`),
    }));
    if (visits.length) out.push({ title: 'Мои записи', hits: visits.slice(0, 8) });

    const prots = (protocols.data ?? []).filter((p) => p.branchId === b.id && has(p.title, p.doctorName)).map<Hit>((p) => ({
      key: `p${p.id}`,
      icon: 'file',
      title: p.title,
      sub: `${fmtDate(p.date)} · ${p.doctorName}`,
      onPress: () => router.push(`/protocol/${p.id}`),
    }));
    if (prots.length) out.push({ title: 'Заключения', hits: prots.slice(0, 8) });

    const sections = SECTIONS.filter((s) => has(s.title, s.words)).map<Hit>((s) => ({
      key: s.path,
      icon: s.icon,
      title: s.title,
      sub: 'Раздел приложения',
      onPress: () => router.push(s.path as never),
    }));
    if (sections.length) out.push({ title: 'Разделы', hits: sections });
    return out;
  }, [q, b, catalog.data, doctors.data, appts.data, protocols.data]);

  const loading = catalog.loading || doctors.loading;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Row gap={10} style={{ padding: 16, paddingBottom: 8 }}>
        <View style={st.input}>
          <Icon name="search" size={20} color={colors.primary} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder={tr('Врач, услуга, запись, раздел…')}
            placeholderTextColor={colors.faint}
            style={st.text}
            returnKeyType="search"
          />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={8}>
              <Icon name="circle-x" size={18} color={colors.faint} />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <T variant="label" color={colors.primary}>Отмена</T>
        </Pressable>
      </Row>
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <ScrollChips>
          {SUGGEST.map((s) => (
            <Chip key={s} label={s} active={q === s} onPress={() => setQ(s)} />
          ))}
        </ScrollChips>
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={{ padding: 16, gap: 14, paddingBottom: 40 }}>
          {q.trim().length < 2 ? (
            <Empty icon="search" title="Найдите что угодно" text={`Услуги и врачи филиала «${b?.name ?? ''}», ваши записи, заключения и разделы приложения.`} />
          ) : loading && !groups.length ? (
            <Loading text="Ищем…" />
          ) : !groups.length ? (
            <Empty icon="search" title="Ничего не найдено" text="Попробуйте другое слово — например, «УЗИ» или фамилию врача." />
          ) : (
            groups.map((g) => (
              <View key={g.title} style={{ gap: 8 }}>
                <T variant="caption">{tr(g.title).toUpperCase()}</T>
                <View style={st.group}>
                  {g.hits.map((h, i) => (
                    <Pressable key={h.key} onPress={h.onPress} style={({ pressed }) => [st.hit, i > 0 && st.sep, pressed && { opacity: 0.8 }]}>
                      <IconBubble name={h.icon} size={40} bg={colors.skySoft} color="#0B7DB8" />
                      <View style={{ flex: 1 }}>
                        <T variant="h3" numberOfLines={1}>{h.title}</T>
                        <T variant="small" numberOfLines={1}>{h.sub}</T>
                      </View>
                      <Icon name="chevron-right" size={18} color={colors.faint} />
                    </Pressable>
                  ))}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  input: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, borderRadius: 25, paddingHorizontal: 16, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.primarySoft },
  text: { flex: 1, fontFamily: fonts.medium, fontSize: 16, color: colors.text, height: 48 },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 12 },
  hit: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  sep: { borderTopWidth: 1, borderTopColor: colors.line },
});
