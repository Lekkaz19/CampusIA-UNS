import NavigationScreen from '../src/features/navigation/NavigationScreen';
import { cartographyPreview } from '../src/features/map/cartographyPreview';
import { Empty, Page } from '../src/shared/components/CampusUI';

export default function NavigationRoute() {
  return cartographyPreview ? <Page header><Empty title="Navegación desactivada"
    detail="Estás viendo la propuesta cartográfica de desarrollo." /></Page> : <NavigationScreen />;
}
