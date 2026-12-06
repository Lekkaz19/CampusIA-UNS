import { useLocalSearchParams } from 'expo-router';
import { Empty, Page } from '../../src/components/CampusUI';
import { GeographicRoute } from '../../src/components/GeographicRoute';
import { locationId } from '../../src/data/catalogEntry';

export default function RouteScreen() {
  const { id, origen, ficha, automatico } = useLocalSearchParams<{ id: string; origen?: string; ficha?: string; automatico?: string }>();
  const fid = locationId(id);
  return fid !== undefined
    ? <GeographicRoute key={id + ':'  + (origen ?? '') + ':' + (automatico ?? '')} fid={fid} ficha={ficha}
      forceGps={automatico === '1'} initialOrigin={origen ? locationId('u-' + origen) : undefined} />
    : <Page header><Empty title="Ruta no disponible" detail="Selecciona un destino del mapa del campus." /></Page>;
}
