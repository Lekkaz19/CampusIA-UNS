import type { SelectionVisual } from '../components/FilterSheet';
import type { IconName } from '../components/CampusUI';

export const categoryGroups = [
  { id: 'aulas', label: 'Aulas', icon: 'school-outline' },
  { id: 'pabellones', label: 'Pabellones', icon: 'business-outline' },
  { id: 'laboratorios', label: 'Laboratorios', icon: 'flask-outline' },
  { id: 'bibliotecas', label: 'Bibliotecas', icon: 'book-outline' },
  { id: 'servicios', label: 'Servicios', icon: 'information-circle-outline' },
  { id: 'deportes', label: 'Deportes', icon: 'football-outline' },
  { id: 'oficinas', label: 'Oficinas', icon: 'briefcase-outline' },
  { id: 'accesos', label: 'Accesos', icon: 'log-in-outline' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

export const allOptionsVisual = { icon: 'options-outline', tone: 'navy' } as const;

const categoryTones: Record<string, SelectionVisual['tone']> = {
  'académico': 'red', administrativo: 'amber', servicio: 'green', sanitario: 'green',
  deportivo: 'green', cultural: 'red', acceso: 'navy', religioso: 'red', 'espacio común': 'green',
};

export function campusCategoryVisual(category?: string): SelectionVisual {
  return category ? { icon: campusIcon('', category), tone: categoryTones[category.toLowerCase()] ?? 'green' } : allOptionsVisual;
}

export function roomVisual(type: string | null): SelectionVisual {
  const value = type?.toLowerCase() ?? '';
  if (value.includes('aula')) return { icon: 'enter-outline', tone: 'red' };
  if (value.includes('laboratorio')) return { icon: 'flask-outline', tone: 'green' };
  if (value.includes('oficina') || value.includes('administrativ')) return { icon: 'briefcase-outline', tone: 'navy' };
  if (value.includes('auditorio')) return { icon: 'easel-outline', tone: 'red' };
  if (value.includes('biblioteca')) return { icon: 'book-outline', tone: 'navy' };
  if (value.includes('sanitario') || value.includes('baño')) return { icon: 'water-outline', tone: 'green' };
  return { icon: 'layers-outline', tone: 'navy' };
}

export function searchGroupVisual(id?: SearchGroup): SelectionVisual {
  const group = categoryGroups.find(item => item.id === id);
  return group ? { icon: group.icon, tone: id === 'aulas' ? 'red' : id === 'deportes' || id === 'servicios' ? 'green' : 'navy' } : allOptionsVisual;
}

export type SearchGroup = typeof categoryGroups[number]['id'];

export function campusIcon(name: string, category = ''): IconName {
  const text = name.toLowerCase();
  if (text.includes('biblioteca')) return 'book-outline';
  if (text.includes('laboratorio')) return 'flask-outline';
  if (text.includes('comedor')) return 'restaurant-outline';
  if (text.includes('pabellón')) return 'business-outline';
  if (text.includes('aula')) return 'school-outline';
  switch (category.toLowerCase()) {
    case 'acceso': return 'log-in-outline';
    case 'deportivo': return 'football-outline';
    case 'administrativo': return 'briefcase-outline';
    case 'servicio': return 'information-circle-outline';
    case 'sanitario': return 'water-outline';
    case 'académico': return 'school-outline';
    case 'cultural': return 'easel-outline';
    case 'religioso': return 'heart-outline';
    default: return 'location-outline';
  }
}

const placeTones: Partial<Record<IconName, SelectionVisual['tone']>> = {
  'school-outline': 'red', 'easel-outline': 'red', 'briefcase-outline': 'amber', 'restaurant-outline': 'amber',
  'water-outline': 'green', 'flask-outline': 'green', 'information-circle-outline': 'green', 'football-outline': 'green',
};

export function campusPlaceVisual(name: string, category: string, linkedBuilding: boolean): SelectionVisual {
  const base = campusIcon(name, category);
  const icon = base === 'school-outline' && linkedBuilding && !name.toLowerCase().includes('aula') ? 'business-outline' : base;
  return { icon, tone: placeTones[icon] ?? 'navy' };
}
