import { useLocalSearchParams } from 'expo-router';
import { Empty, Page } from '../../src/shared/components/CampusUI';
import { GeographicPlace } from '../../src/features/catalog/GeographicPlace';
import { buildingIds, locationId } from '../../src/features/catalog/catalogEntry';

export default function PlaceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fid = locationId(id);
  const building = buildingIds(id);
  return fid !== undefined || building
    ? <GeographicPlace key={id} fid={fid} buildingId={building?.building} roomId={building?.room} />
    : <Page header><Empty title="Lugar no disponible" detail="Busca el lugar en el catálogo del campus." /></Page>;
}
