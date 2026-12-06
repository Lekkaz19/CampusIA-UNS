import { useLocalSearchParams } from 'expo-router';
import { Empty, Page } from '../../src/components/CampusUI';
import { GeographicPlace } from '../../src/components/GeographicPlace';
import { buildingIds, locationId } from '../../src/data/catalogEntry';

export default function PlaceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fid = locationId(id);
  const building = buildingIds(id);
  return fid !== undefined || building
    ? <GeographicPlace key={id} fid={fid} buildingId={building?.building} roomId={building?.room} />
    : <Page header><Empty title="Lugar no disponible" detail="Busca el lugar en el catálogo del campus." /></Page>;
}
