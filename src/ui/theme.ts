/** Палитра MyDoc: синий + голубой. Белый — только для мелких поверхностей, не основной фон. */
export const colors = {
  ink: '#0E1F4D',
  text: '#13265A',
  muted: '#5B6E96',
  faint: '#8B9BBE',

  primary: '#2457E6',
  primaryDark: '#163C9E',
  primarySoft: '#DCE6FD',
  sky: '#3FB2F0',
  skySoft: '#D6EEFC',
  ice: '#EEF5FF',

  bg: '#E6EFFB',
  bgDeep: '#D3E2F7',
  surface: '#F6FAFF',
  card: '#FBFDFF',
  line: '#CBDAF1',

  success: '#10936B',
  successSoft: '#D9F4EA',
  warning: '#C77700',
  warningSoft: '#FFF1D9',
  danger: '#D93A4A',
  dangerSoft: '#FDE3E6',

  // совместимость со старыми именами
  navy: '#0E1F4D',
  border: '#CBDAF1',
};

/** Мягкие подложки разделов (как цветные блоки каталога) — все в сине-голубой гамме. */
export const tints = ['#D9E6FD', '#D3F0FB', '#E0E2FB', '#D4F2EE', '#DCEBFA', '#E4E9FB'];

export const gradients = {
  hero: ['#1C47CF', '#2F7BEA', '#4DBDF3'] as const,
  deep: ['#0E1F4D', '#1C3F9B'] as const,
  sky: ['#CFE6FD', '#E6F4FE'] as const,
  boot: ['#0F2C7A', '#1E5BDB', '#47B5F1'] as const,
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
export const space = (n: number) => n * 4;

export const fonts = {
  display: 'TenorSans_400Regular',
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
};

export const shadow = {
  shadowColor: '#1B3C8F',
  shadowOpacity: 0.08,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};
