import { LinearGradient } from 'expo-linear-gradient';
import { Children, isValidElement, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { tr } from '@/lib/i18n';
import { useNetwork, useOutboxCount } from '@/lib/offline';
import { TIPS } from '@/lib/tips';

import { Icon, type IconName } from './icons';
import { colors, fonts, gradients, radius, shadow, space } from './theme';

export { Icon, type IconName };

/** Отступ снизу под плавающую панель вкладок. */
export const TAB_BAR_SPACE = 112;

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  padded = true,
  edges = [],
  header,
  tabs,
  bg = colors.bg,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  header?: ReactNode;
  tabs?: boolean;
  bg?: string;
}) {
  const content = <View style={[padded && { padding: space(4), gap: space(3) }]}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={edges}>
      {header}
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ paddingBottom: tabs ? TAB_BAR_SPACE : space(10) }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}
        >
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; tone?: string }) {
  const base = [s.card, tone ? { backgroundColor: tone, borderColor: 'transparent' } : null, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.88, transform: [{ scale: 0.99 }] }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

export function T({
  children,
  variant = 'body',
  color,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  variant?: 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'small' | 'label' | 'caption';
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[s[variant], color ? { color } : null, style]}>
      {trChildren(children)}
    </Text>
  );
}

/** Перевод текстовых детей: строки целиком, массивы (текст + выражения) — по частям, с шаблонами. */
export function trChildren(children: ReactNode): ReactNode {
  if (typeof children === 'string') return tr(children);
  if (Array.isArray(children)) {
    if (children.every((c) => typeof c === 'string' || typeof c === 'number')) return tr(children.join(''));
    return Children.map(children, (c) => (typeof c === 'string' ? tr(c) : isValidElement(c) ? c : c));
  }
  return children;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  style,
  small,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent' | 'light';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const palette = {
    primary: { bg: colors.primary, fg: '#fff' },
    secondary: { bg: colors.primarySoft, fg: colors.primary },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    ghost: { bg: 'transparent', fg: colors.primary },
    accent: { bg: colors.sky, fg: '#fff' },
    light: { bg: 'rgba(255,255,255,0.92)', fg: colors.primaryDark },
  }[variant];
  const off = disabled || loading;
  const inner = loading ? (
    <ActivityIndicator color={palette.fg} />
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icon ? <Icon name={icon} size={small ? 16 : 19} color={palette.fg} stroke={2} /> : null}
      <Text style={[s.btnText, small && { fontSize: 14 }, { color: palette.fg }]}>{tr(title)}</Text>
    </View>
  );
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        s.btn,
        small && { minHeight: 40, paddingHorizontal: 14 },
        { backgroundColor: palette.bg, opacity: off ? 0.5 : pressed ? 0.86 : 1 },
        variant === 'primary' && !off ? s.btnGlow : null,
        style,
      ]}
    >
      {variant === 'primary' ? (
        <LinearGradient colors={[colors.primary, '#3A86F0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]} />
      ) : null}
      {inner}
    </Pressable>
  );
}

export function Input({ label, error, icon, ...props }: TextInputProps & { label?: string; error?: string | null; icon?: IconName }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <View style={[s.inputWrap, props.multiline && { alignItems: 'flex-start' }, error ? { borderColor: colors.danger } : null]}>
        {icon ? <Icon name={icon} size={19} color={colors.faint} /> : null}
        <TextInput
          placeholderTextColor={colors.faint}
          {...props}
          placeholder={props.placeholder ? tr(props.placeholder) : undefined}
          style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top', paddingTop: 12 }, props.style]}
        />
      </View>
      {error ? <T variant="small" color={colors.danger}>{error}</T> : null}
    </View>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      {icon ? <Icon name={icon} size={15} color={active ? '#fff' : colors.primary} /> : null}
      <Text style={[s.chipText, active && { color: '#fff' }]}>{tr(label)}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = 'info' }: { label: string; tone?: 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'sky' }) {
  const p = {
    info: [colors.primarySoft, colors.primary],
    sky: [colors.skySoft, '#0B7DB8'],
    success: [colors.successSoft, colors.success],
    warning: [colors.warningSoft, colors.warning],
    danger: [colors.dangerSoft, colors.danger],
    neutral: ['#E3EAF6', colors.muted],
  }[tone];
  return (
    <View style={[s.badge, { backgroundColor: p[0] }]}>
      <Text style={[s.badgeText, { color: p[1] }]}>{tr(label)}</Text>
    </View>
  );
}

export function Row({ children, style, gap = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function InfoLine({ icon, text, color }: { icon: IconName; text: string; color?: string }) {
  return (
    <Row gap={9}>
      <Icon name={icon} size={17} color={color ?? colors.faint} />
      <T variant="small" style={{ flex: 1 }} color={color}>
        {text}
      </T>
    </Row>
  );
}

/** Круглая/скруглённая подложка под иконку. */
export function IconBubble({ name, size = 44, bg = colors.primarySoft, color = colors.primary, iconSize }: { name: IconName; size?: number; bg?: string; color?: string; iconSize?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={iconSize ?? size * 0.5} color={color} />
    </View>
  );
}

/* ---------- Загрузка: анимированный пульс + советы ---------- */

function useTip(intervalMs = 3800) {
  // Первый совет — по дню (одинаково на сервере и клиенте, без ошибок гидратации на web).
  const [i, setI] = useState(() => Math.floor(Date.now() / 86_400_000) % TIPS.length);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % TIPS.length), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return TIPS[i];
}

function Pulse({ size = 64, color = colors.primary, light }: { size?: number; color?: string; light?: boolean }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a]);
  const ring = (delay: number) => {
    const v = Animated.modulo(Animated.add(a, delay), 1);
    return (
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: light ? 'rgba(255,255,255,0.7)' : color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.7] }) }],
        }}
      />
    );
  };
  return (
    <View style={{ width: size * 1.8, height: size * 1.8, alignItems: 'center', justifyContent: 'center' }}>
      {ring(0)}
      {ring(0.5)}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: light ? 'rgba(255,255,255,0.18)' : colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="heart-pulse" size={size * 0.48} color={light ? '#fff' : color} stroke={2} />
      </View>
    </View>
  );
}

export function Loading({ text = 'Загружаем данные…', compact }: { text?: string; compact?: boolean }) {
  const tip = useTip();
  if (compact) {
    return (
      <Row gap={10} style={{ padding: space(3), justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
        <T variant="small">{text}</T>
      </Row>
    );
  }
  return (
    <View style={s.loadingCard}>
      <Pulse size={52} />
      <T variant="label" color={colors.primary} style={{ marginTop: -4 }}>{tr(text)}</T>
      <View style={s.tip}>
        <IconBubble name={tip.icon} size={34} bg={colors.skySoft} color="#0B7DB8" />
        <View style={{ flex: 1 }}>
          <T variant="label" color={colors.text}>{tip.title}</T>
          <T variant="small">{tip.text}</T>
        </View>
      </View>
    </View>
  );
}

/** Полноэкранная заставка при запуске и долгих операциях. */
export function BootScreen({ text = 'Подключаемся к MyDoc…' }: { text?: string }) {
  const tip = useTip(4200);
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient colors={gradients.boot} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 24, paddingHorizontal: 28 }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <Pulse size={86} light />
        <Text style={{ fontFamily: fonts.display, fontSize: 40, color: '#fff', letterSpacing: 1 }}>MyDoc</Text>
        <T color="rgba(255,255,255,0.85)" style={{ textAlign: 'center' }}>Ваши клиники, врачи и медкарта — в одном приложении</T>
        <Row gap={8} style={{ marginTop: 10 }}>
          <ActivityIndicator color="#fff" size="small" />
          <T variant="small" color="rgba(255,255,255,0.85)">{text}</T>
        </Row>
      </View>
      <View style={{ backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.lg, padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <IconBubble name={tip.icon} size={42} bg="rgba(255,255,255,0.2)" color="#fff" />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="caption" color="rgba(255,255,255,0.7)">СОВЕТ ДНЯ</T>
          <T variant="label" color="#fff">{tip.title}</T>
          <T variant="small" color="rgba(255,255,255,0.85)">{tip.text}</T>
        </View>
      </View>
    </LinearGradient>
  );
}

/** Плашка «нет сети» и очередь отправки — показывается в шапке экранов. */
export function OfflineBanner() {
  const online = useNetwork();
  const queued = useOutboxCount();
  if (online && !queued) return null;
  return (
    <View style={[s.notice, { backgroundColor: online ? colors.skySoft : colors.warningSoft, marginHorizontal: 16, marginBottom: 6, paddingVertical: 8 }]}>
      <Icon name={online ? 'refresh' : 'offline'} size={17} color={online ? '#0B7DB8' : colors.warning} />
      <T variant="small" color={colors.text} style={{ flex: 1 }}>
        {online
          ? tr('Отправляем сохранённые изменения: {0}', queued)
          : queued
            ? tr('Нет интернета. Показаны сохранённые данные. Ждут отправки: {0}', queued)
            : tr('Нет интернета. Показаны сохранённые данные.')}
      </T>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ alignItems: 'center', gap: 10 }}>
      <IconBubble name="offline" bg={colors.dangerSoft} color={colors.danger} />
      <T style={{ textAlign: 'center' }}>{message}</T>
      {onRetry ? <Button title="Повторить" variant="secondary" icon="refresh" small onPress={onRetry} /> : null}
    </Card>
  );
}

export function Empty({ icon = 'files', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', padding: space(6), gap: 10 }}>
      <IconBubble name={icon} size={64} bg={colors.skySoft} color="#0B7DB8" />
      <T variant="h3" style={{ textAlign: 'center' }}>{title}</T>
      {text ? <T variant="small" style={{ textAlign: 'center' }}>{text}</T> : null}
      {action}
    </View>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <View style={{ gap: space(2.5), marginTop: space(2) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="h2">{title}</T>
        {action}
      </Row>
      {children}
    </View>
  );
}

export function LinkText({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8}>
      <T variant="label" color={colors.primary}>{title}</T>
    </Pressable>
  );
}

export function Notice({ text, tone = 'info', icon = 'info' }: { text: string; tone?: 'info' | 'warning' | 'success'; icon?: IconName }) {
  const bg = tone === 'warning' ? colors.warningSoft : tone === 'success' ? colors.successSoft : colors.skySoft;
  const fg = tone === 'warning' ? colors.warning : tone === 'success' ? colors.success : '#0B7DB8';
  return (
    <View style={[s.notice, { backgroundColor: bg }]}>
      <Icon name={icon} size={18} color={fg} />
      <T variant="small" style={{ flex: 1 }} color={colors.text}>{text}</T>
    </View>
  );
}

export function ScrollChips({ children, inset = 0 }: { children: ReactNode; inset?: number }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={inset ? { marginHorizontal: -inset } : undefined}
      contentContainerStyle={{ gap: 10, paddingVertical: 2, paddingHorizontal: inset }}
    >
      {children}
    </ScrollView>
  );
}

export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={s.segment}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} style={[s.segmentItem, on && s.segmentOn]}>
            <T variant="label" color={on ? colors.primary : colors.muted}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Псевдо-поле поиска (открывает экран поиска). */
export function SearchBar({ placeholder, onPress }: { placeholder: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.search, pressed && { opacity: 0.85 }]}>
      <Icon name="search" size={20} color={colors.muted} />
      <T color={colors.faint} style={{ flex: 1 }} numberOfLines={1}>{placeholder}</T>
    </Pressable>
  );
}

export function Toggle({ value, onChange, label, hint, icon }: { value: boolean; onChange: (v: boolean) => void; label: string; hint?: string; icon?: IconName }) {
  return (
    <Row gap={12} style={{ paddingVertical: 6 }}>
      {icon ? <IconBubble name={icon} size={38} /> : null}
      <View style={{ flex: 1 }}>
        <T variant="label" color={colors.text}>{label}</T>
        {hint ? <T variant="small">{hint}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.line }} thumbColor="#fff" />
    </Row>
  );
}

/** Нижняя шторка. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(10,24,64,0.35)' }} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
        <View style={s.grabber} />
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <T variant="h2">{title}</T>
          <Pressable onPress={onClose} hitSlop={10} style={s.closeBtn}>
            <Icon name="x" size={18} color={colors.muted} />
          </Pressable>
        </Row>
        {children}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space(4),
    gap: space(2),
    borderWidth: 1,
    borderColor: 'rgba(203,218,241,0.6)',
    ...shadow,
  },
  display: { fontFamily: fonts.display, fontSize: 32, color: colors.ink, lineHeight: 38 },
  h1: { fontFamily: fonts.display, fontSize: 27, color: colors.ink, lineHeight: 33 },
  h2: { fontFamily: fonts.display, fontSize: 21, color: colors.ink, lineHeight: 27 },
  h3: { fontFamily: fonts.bold, fontSize: 16, color: colors.text, lineHeight: 21 },
  body: { fontFamily: fonts.medium, fontSize: 15, color: colors.text, lineHeight: 21 },
  small: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, lineHeight: 18 },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.muted, lineHeight: 19 },
  caption: { fontFamily: fonts.bold, fontSize: 11, color: colors.muted, letterSpacing: 0.8 },
  btn: {
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(5),
    overflow: 'hidden',
  },
  btnGlow: { shadowColor: colors.primary, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  btnText: { fontFamily: fonts.bold, fontSize: 16 },
  inputWrap: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: space(3.5),
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  input: { flex: 1, minHeight: 50, fontSize: 16, color: colors.text, fontFamily: fonts.medium, paddingVertical: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  badgeText: { fontFamily: fonts.bold, fontSize: 12 },
  notice: { flexDirection: 'row', gap: 10, padding: space(3.5), borderRadius: radius.md, alignItems: 'flex-start' },
  loadingCard: { alignItems: 'center', gap: 10, paddingVertical: space(4) },
  tip: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    marginTop: 6,
    alignSelf: 'stretch',
  },
  segment: { flexDirection: 'row', backgroundColor: colors.bgDeep, borderRadius: radius.pill, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 10, borderRadius: radius.pill, alignItems: 'center' },
  segmentOn: { backgroundColor: colors.card, ...shadow, shadowOpacity: 0.06 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(203,218,241,0.8)',
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 20,
    gap: 10,
    maxHeight: '80%',
  },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 6 },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.bgDeep, alignItems: 'center', justifyContent: 'center' },
});
