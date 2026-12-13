import { useLocalSearchParams } from 'expo-router';
import { Empty, Page } from '../../src/shared/components/CampusUI';
import { GeographicRoute } from '../../src/features/navigation/GeographicRoute';
import { cartographyPreview, cartographySynchronized } from '../../src/features/map/cartographyPreview';
import { locationId } from '../../src/features/catalog/catalogEntry';

export default function RouteScreen() {
  const { id, origen, ficha, automatico, elegirOrigen } = useLocalSearchParams<{ id: string; origen?: string; ficha?: string; automatico?: string; elegirOrigen?: string }>();
  if (cartographyPreview && !cartographySynchronized) return <Page header><Empty title="Rutas desactivadas"
    detail="Estás viendo la propuesta cartográfica de desarrollo." /></Page>;
  const fid = locationId(id);
  return fid !== undefined
    ? <GeographicRoute key={id + ':'  + (origen ?? '') + ':' + (automatico ?? '') + ':' + (elegirOrigen ?? '')} fid={fid} ficha={ficha}
      forceGps={automatico === '1'} selectMapOrigin={elegirOrigen === '1'} initialOrigin={origen ? locationId('u-' + origen) : undefined} />
    : <Page header><Empty title="Ruta no disponible" detail="Selecciona un destino del mapa del campus." /></Page>;
}
