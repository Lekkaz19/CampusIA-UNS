import { FilterOptions, FilterSheet } from '../catalog/FilterSheet';
import { noticeCategories, noticeCategoryOption, noticeLabels } from './noticePresentation';
import type { NoticeCategory } from './types';

export function NoticeCategoryFilter({ value, onChange }: {
  value?: NoticeCategory;
  onChange: (value?: NoticeCategory) => void;
}) {
  return <FilterSheet title="Categoría de aviso" triggerLabel={value ? noticeLabels[value] : 'Categorías'}
    triggerIcon={noticeCategoryOption(value ?? '').icon} value={value} defaults={undefined}
    summary={value ? [noticeLabels[value]] : []} showSummary={false} onApply={onChange}>
    {(draft, set) => <FilterOptions options={[undefined, ...noticeCategories]} value={draft}
      label={category => category ? noticeLabels[category] : 'Todas las categorías'}
      appearance={category => noticeCategoryOption(category ?? '')} onChange={set} />}
  </FilterSheet>;
}
