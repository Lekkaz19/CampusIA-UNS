import NavigationScreen from '../src/features/navigation/NavigationScreen';
import { cartographyPreview, cartographySynchronized } from '../src/features/map/cartographyPreview';
import { Empty, Page } from '../src/shared/components/CampusUI';

export default function NavigationRoute() {
  return cartographyPreview && !cartographySynchronized ? <Page header><Empty title="Navegación desactivada"
    detail="Estás viendo la propuesta cartográfica de desarrollo." /></Page> : <NavigationScreen />;
}
