import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LANGS, useLang } from '@/lib/i18n';

import { colors, fonts } from './theme';

/** Переключатель языка: қазақша / русский / English. */
export function LangSwitch({ light, align = 'flex-start' }: { light?: boolean; align?: 'flex-start' | 'flex-end' }) {
  const { lang, setLang } = useLang();
  return (
    <View style={[st.wrap, { alignSelf: align }, light && { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
      {LANGS.map((l) => {
        const on = l.key === lang;
        return (
          <Pressable key={l.key} onPress={() => setLang(l.key)} style={[st.item, on && { backgroundColor: light ? '#fff' : colors.primary }]} accessibilityLabel={l.label}>
            <Text style={[st.text, { color: on ? (light ? colors.primary : '#fff') : light ? '#fff' : colors.muted }]}>{l.short}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: colors.bgDeep, borderRadius: 999, padding: 3 },
  item: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  text: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.5 },
});
