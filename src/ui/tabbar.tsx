import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tr } from '@/lib/i18n';

import { Icon, type IconName } from './icons';
import { colors, fonts } from './theme';

/** Плавающая панель вкладок с «таблеткой» активного раздела. */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, icons }: BottomTabBarProps & { icons: Record<string, IconName> }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[st.outer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={st.bar}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const opts = descriptors[route.key].options;
          const label = typeof opts.title === 'string' ? opts.title : route.name;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !e.defaultPrevented) navigateToTab(route.key);
              }}
              style={[st.item, focused && st.itemOn]}
            >
              <Icon name={icons[route.name] ?? 'grid'} size={22} color={focused ? colors.primary : colors.faint} stroke={focused ? 2.2 : 1.8} />
              <Text style={[st.label, { color: focused ? colors.primary : colors.faint }]} numberOfLines={1}>{tr(label)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  outer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14 },
  bar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(246,250,255,0.97)',
    borderRadius: 32,
    padding: 6,
    borderWidth: 1,
    borderColor: 'rgba(203,218,241,0.9)',
    shadowColor: '#1B3C8F',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 26, gap: 3 },
  itemOn: { backgroundColor: colors.primarySoft },
  label: { fontFamily: fonts.semibold, fontSize: 11 },
});
