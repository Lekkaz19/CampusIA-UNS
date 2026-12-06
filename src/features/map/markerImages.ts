import { noticeImages } from './noticeMarkerImages';
import type { NoticeBadge } from '../notices/mapNotices';
import { campusIcon, campusPlaceVisual } from '../catalog/campusCategories';

const symbols = {
  access: require('../../../assets/marcadores/access.png'),
  classroom: require('../../../assets/marcadores/classroom.png'),
  building: require('../../../assets/marcadores/building.png'),
  lab: require('../../../assets/marcadores/lab.png'),
  library: require('../../../assets/marcadores/library.png'),
  office: require('../../../assets/marcadores/office.png'),
  service: require('../../../assets/marcadores/service.png'),
  sport: require('../../../assets/marcadores/sport.png'),
  food: require('../../../assets/marcadores/food.png'),
  restroom: require('../../../assets/marcadores/restroom.png'),
  culture: require('../../../assets/marcadores/culture.png'),
  location: require('../../../assets/marcadores/location.png'),
  origin: require('../../../assets/marcadores/origin.png'),
  destination: require('../../../assets/marcadores/destination.png'),
  pedestrian: require('../../../assets/marcadores/pedestrian.png'),
  cluster_more: require('../../../assets/marcadores/cluster_more.png'),
};
const clusterImages: Record<number, number> = {
  2: require('../../../assets/marcadores/cluster_2.png'),
  3: require('../../../assets/marcadores/cluster_3.png'),
  4: require('../../../assets/marcadores/cluster_4.png'),
  5: require('../../../assets/marcadores/cluster_5.png'),
  6: require('../../../assets/marcadores/cluster_6.png'),
  7: require('../../../assets/marcadores/cluster_7.png'),
  8: require('../../../assets/marcadores/cluster_8.png'),
  9: require('../../../assets/marcadores/cluster_9.png'),
  10: require('../../../assets/marcadores/cluster_10.png'),
  11: require('../../../assets/marcadores/cluster_11.png'),
  12: require('../../../assets/marcadores/cluster_12.png'),
  13: require('../../../assets/marcadores/cluster_13.png'),
  14: require('../../../assets/marcadores/cluster_14.png'),
  15: require('../../../assets/marcadores/cluster_15.png'),
  16: require('../../../assets/marcadores/cluster_16.png'),
  17: require('../../../assets/marcadores/cluster_17.png'),
  18: require('../../../assets/marcadores/cluster_18.png'),
  19: require('../../../assets/marcadores/cluster_19.png'),
  20: require('../../../assets/marcadores/cluster_20.png'),
  21: require('../../../assets/marcadores/cluster_21.png'),
  22: require('../../../assets/marcadores/cluster_22.png'),
  23: require('../../../assets/marcadores/cluster_23.png'),
  24: require('../../../assets/marcadores/cluster_24.png'),
  25: require('../../../assets/marcadores/cluster_25.png'),
  26: require('../../../assets/marcadores/cluster_26.png'),
  27: require('../../../assets/marcadores/cluster_27.png'),
  28: require('../../../assets/marcadores/cluster_28.png'),
  29: require('../../../assets/marcadores/cluster_29.png'),
  30: require('../../../assets/marcadores/cluster_30.png'),
  31: require('../../../assets/marcadores/cluster_31.png'),
  32: require('../../../assets/marcadores/cluster_32.png'),
  33: require('../../../assets/marcadores/cluster_33.png'),
  34: require('../../../assets/marcadores/cluster_34.png'),
};
const categorySymbol: Partial<Record<ReturnType<typeof campusIcon>, keyof typeof symbols>> = {
  'log-in-outline': 'access', 'school-outline': 'classroom', 'business-outline': 'building',
  'flask-outline': 'lab', 'book-outline': 'library', 'briefcase-outline': 'office',
  'information-circle-outline': 'service', 'football-outline': 'sport', 'restaurant-outline': 'food',
  'water-outline': 'restroom', 'easel-outline': 'culture',
};

export const originImage = symbols.origin;
export const destinationImage = symbols.destination;
export const pedestrianImage = symbols.pedestrian;
export const clusterImage = (count: number, badge?: NoticeBadge): number =>
  (badge && noticeImages[clusterImages[count] ? 'cluster_' + count : 'cluster_more']?.[badge]) || clusterImages[count] || symbols.cluster_more;
export const originMarkerImage = (badge?: NoticeBadge) => badge ? noticeImages.origin[badge] : originImage;
export function locationImage(name: string, category: string, linkedBuilding = false, badge?: NoticeBadge): number {
  const symbol = categorySymbol[campusPlaceVisual(name, category, linkedBuilding).icon] ?? 'location';
  return (badge && noticeImages[symbol]?.[badge]) || symbols[symbol];
}
