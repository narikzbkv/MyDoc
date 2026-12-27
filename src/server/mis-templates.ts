import data from './mis-templates.json';
import type { ProtocolField, ProtocolGroup } from './protocols';

/**
 * Шаблоны из кабинета врача МИС (список «Доступные шаблоны» на странице приёма), которых нет ни среди
 * осмотров MyDoc, ни среди встроенных бланков. В API MyDoc метода для шаблонов нет, поэтому структура
 * сохранена в mis-templates.json: разделы, подписи, единицы и варианты ответов.
 * Таблицы бланков разбиты на отдельные поля, чтобы их можно было надиктовать. Примеры заключений не
 * подставляются в протокол сами, а показываются подсказками; тексты с данными пациентов удалены.
 */

interface RawTemplate {
  /** Номер шаблона в МИС (prot_id). */
  id: number;
  title: string;
  /** Название в списке МИС, с пометками клиники: «++ (новый) …». */
  mis: string;
  groups: { name: string; fields: (Pick<ProtocolField, 'label' | 'type'> & Partial<ProtocolField>)[] }[];
}

export interface MisTemplate { id: number; title: string; mark?: string; groups: ProtocolGroup[] }

export const MIS_TEMPLATES: MisTemplate[] = (data as RawTemplate[]).map((t) => {
  // Пометка перед названием различает версии одного бланка.
  const at = t.mis.indexOf(t.title);
  return {
    id: t.id,
    title: t.title,
    mark: at > 0 ? t.mis.slice(0, at).trim() : undefined,
    groups: t.groups.map((g, i) => ({
      num: i + 1,
      name: g.name,
      fields: g.fields.map((f) => ({ options: [], flags: f.options ? '1,1,1' : '1,1', value: '', ...f })),
    })),
  };
});
