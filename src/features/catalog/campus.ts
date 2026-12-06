// Tipos para el espacio local de pruebas del administrador.
export const placeTypes = ['Pabellón', 'Servicio', 'Edificio'] as const;
export type PlaceType = typeof placeTypes[number];
export type Place = { id: string; name: string; type: PlaceType; description: string };

export function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
