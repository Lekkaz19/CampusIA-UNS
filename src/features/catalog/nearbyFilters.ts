import type { Category, NearbyQuery } from '../../shared/services/campus';

const serviceCategories = { sanitarios: 'Sanitario', bibliotecas: 'Servicio', comedor: 'Servicio' } as const;

export function compatibleCategory(categories: Category[], service: NearbyQuery['servicio']) {
  if (!service || service === 'laboratorios') return undefined;
  return categories.find(category => category.nombre === serviceCategories[service])?.id;
}

export function proximityCount(total: number, notices: boolean) {
  return `${total} ${notices ? total === 1 ? 'aviso cercano' : 'avisos cercanos'
    : total === 1 ? 'lugar próximo' : 'lugares próximos'}`;
}
