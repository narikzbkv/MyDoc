import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fmtDateShort, money } from '@/lib/format';

import { Icon, ScrollChips, T, type IconName } from './components';
import { categoryIcon } from './icons';
import { colors, fonts, radius, tints } from './theme';
import { tr } from '@/lib/i18n';

export interface CatalogService {
  id: number; categoryId: number; name: string; cost: number; costFrom: boolean; durationMin: number; firstDate: string;
  description: string; promo: boolean; reason?: string;
}
export interface Catalog {
  categories: { id: number; name: string; services: CatalogService[]; phoneOnly?: { id: number; name: string; cost: number }[] }[];
  recommended: CatalogService[];
}

const ART: [string, string][] = [
  ['#2B62E8', '#5BC0F5'],
  ['#1E88D9', '#7FD3F7'],
  ['#4B5FE0', '#8EA7F7'],
  ['#1B9AAA', '#6FD6DE'],
];

function book(branchId: number, s: CatalogService) {
  router.push({ pathname: '/book', params: { branchId: String(branchId), serviceId: String(s.id), serviceName: s.name } });
}

/** Карточка услуги как в витрине: иллюстрация, цена, название, кнопка «Выбрать». */
export function ServiceCard({ s, branchId, icon, art = 0, width = 196 }: { s: CatalogService; branchId: number; icon: IconName; art?: number; width?: number }) {
  const [a, b] = ART[art % ART.length];
  return (
    <View style={[st.card, { width }]}>
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.art}>
        <View style={st.artCircle} />
        <View style={[st.artCircle, { right: -30, top: 40, width: 90, height: 90, opacity: 0.12 }]} />
        <Icon name={icon} size={58} color="#fff" stroke={1.4} />
        {s.promo ? (
          <View style={st.tag}>
            <T variant="caption" color={colors.primary}>АКЦИЯ</T>
          </View>
        ) : s.reason ? (
          <View style={st.tag}>
            <Icon name="sparkles" size={12} color={colors.primary} />
          </View>
        ) : null}
      </LinearGradient>
      <Text style={st.price}>{s.costFrom ? 'от ' : ''}{money(s.cost)}</Text>
      <T variant="small" color={colors.text} numberOfLines={2} style={{ minHeight: 36 }}>{s.name}</T>
      <T variant="small" numberOfLines={1}>{s.durationMin} мин · с {fmtDateShort(s.firstDate)}</T>
      {s.reason ? <T variant="caption" color={colors.primary} numberOfLines={1}>{tr(s.reason).toUpperCase()}</T> : null}
      <Pressable onPress={() => book(branchId, s)} style={({ pressed }) => [st.choose, pressed && { opacity: 0.8 }]}>
        <Text style={st.chooseText}>Выбрать</Text>
      </Pressable>
    </View>
  );
}

/** Блок категории — цветная подложка + горизонтальная лента услуг. */
export function CategoryShelf({ title, subtitle, services, branchId, index, onAll, phoneOnly }: {
  title: string; subtitle?: string; services: CatalogService[]; branchId: number; index: number; onAll?: () => void;
  phoneOnly?: { id: number; name: string; cost: number }[];
}) {
  return (
    <View style={[st.shelf, { backgroundColor: tints[index % tints.length] }]}>
      <View style={st.shelfHead}>
        <View style={{ flex: 1 }}>
          <T variant="h2">{title}</T>
          {subtitle ? <T variant="small">{subtitle}</T> : null}
        </View>
        {onAll ? (
          <Pressable onPress={onAll} hitSlop={8} style={st.allBtn}>
            <T variant="label" color={colors.primary}>Все</T>
            <Icon name="chevron-right" size={16} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>
      <ScrollChips inset={16}>
        {services.map((s, i) => (
          <ServiceCard key={s.id} s={s} branchId={branchId} icon={categoryIcon(title === 'Рекомендуем вам' ? s.name : title)} art={index + i} />
        ))}
      </ScrollChips>
      {phoneOnly?.length ? (
        <View style={{ paddingHorizontal: 18, gap: 4 }}>
          <T variant="caption">ЗАПИСЬ ЧЕРЕЗ РЕГИСТРАТУРУ</T>
          {phoneOnly.slice(0, 4).map((p) => (
            <T key={p.id} variant="small" numberOfLines={1}>• {p.name} — {money(p.cost)}</T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  shelf: { borderRadius: radius.xl, paddingVertical: 18, gap: 14, marginHorizontal: -4 },
  shelfHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
  allBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(255,255,255,0.6)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 10, gap: 6 },
  art: { height: 128, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottomLeftRadius: 60, borderBottomRightRadius: 60 },
  artCircle: { position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: '#fff', opacity: 0.14, left: -40, top: -50 },
  tag: { position: 'absolute', top: 8, left: 8, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, flexDirection: 'row', alignItems: 'center' },
  price: { fontFamily: fonts.extrabold, fontSize: 19, color: colors.primary, marginTop: 4 },
  choose: { marginTop: 4, height: 42, borderRadius: 999, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  chooseText: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
});
