import { Redirect, useLocalSearchParams } from 'expo-router';
import { Page } from '../src/shared/components/CampusUI';

import { NearbyExplorer } from '../src/features/catalog/NearbyExplorer';

export default function NearbyScreen() {
  const { referencia, avisos, aviso, entrada } = useLocalSearchParams<{ referencia?: string; avisos?: string; aviso?: string; entrada?: string }>();
  if (avisos === '1' || aviso) return <Redirect href={{ pathname: '/(tabs)/notices', params: {
    modo: 'cercanos', ...(referencia ? { referencia } : {}), ...(aviso ? { aviso } : {}),
  } }} />;
  return <Page header><NearbyExplorer key={entrada ?? 'directa'} initialMap={entrada === 'mapa'} initialReference={Number(referencia) || undefined} /></Page>;
}
