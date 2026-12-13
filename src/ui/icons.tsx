import { memo, useMemo } from 'react';
import { SvgXml } from 'react-native-svg';

import { SOLAR } from './solar';

// Иконки Solar (480 Design): duotone для смысловых иконок, линейные — для стрелок и действий.
export type IconName = keyof typeof SOLAR;

function IconImpl({ name, size = 22, color = '#13265A', stroke = 1.8, fill }: { name: IconName; size?: number; color?: string; stroke?: number; fill?: string }) {
  // Звезда без заливки — контурная (рейтинг).
  const key: IconName = name === 'star' && !fill ? 'star-outline' : name;
  const xml = useMemo(() => {
    const body = (SOLAR[key] ?? SOLAR.info).replaceAll('currentColor', fill ?? color).replace(/stroke-width="1\.5"/g, `stroke-width="${Math.max(1.2, stroke * 0.85)}"`);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`;
  }, [key, color, fill, stroke]);
  return <SvgXml xml={xml} width={size} height={size} />;
}

export const Icon = memo(IconImpl);

export function categoryIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/узи|ультразв/.test(n)) return 'scan';
  if (/анализ|лаборат|кров|мазок/.test(n)) return 'test-tubes';
  if (/гинек|репрод|беремен/.test(n)) return 'flower';
  if (/педиатр|детск|ребен/.test(n)) return 'baby';
  if (/кардио|сердц|экг/.test(n)) return 'heart-pulse';
  if (/хирург/.test(n)) return 'scissors';
  if (/невро|психо/.test(n)) return 'brain';
  if (/офтальм|глаз/.test(n)) return 'eye';
  if (/вакцин|привив|процедур|инъек/.test(n)) return 'syringe';
  if (/терапевт|консульт|приём|прием/.test(n)) return 'stethoscope';
  return 'hospital';
}
