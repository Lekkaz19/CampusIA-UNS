import { Redirect, useLocalSearchParams } from 'expo-router';
import { Page } from '../src/shared/components/CampusUI';
import { NearbyExplorer } from '../src/features/catalog/NearbyExplorer';

export default function NearbyScreen() {
  const { referencia, avisos, aviso } = useLocalSearchParams<{ referencia?: string; avisos?: string; aviso?: string }>();
  if (avisos === '1' || aviso) return <Redirect href={{ pathname: '/(tabs)/notices', params: {
    modo: 'cercanos', ...(referencia ? { referencia } : {}), ...(aviso ? { aviso } : {}),
  } }} />;
  return <Page header><NearbyExplorer initialReference={Number(referencia) || undefined} /></Page>;
}
