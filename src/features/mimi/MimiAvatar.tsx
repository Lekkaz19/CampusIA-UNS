import { Ionicons } from '@expo/vector-icons';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { colors } from '../../shared/components/CampusUI';

export function MimiAvatar({ source, size = 48 }: { source?: ImageSourcePropType; size?: number }) {
  const frame = { width: size, height: size, borderRadius: size / 2 };
  return source
    ? <Image source={source} style={frame} accessible={false} />
    : <View style={[frame, { backgroundColor: '#E4ECF5', alignItems: 'center', justifyContent: 'center' }]}
        accessibilityElementsHidden importantForAccessibility="no">
        <Ionicons name="paw" size={size * 0.46} color={colors.navy} />
      </View>;
}
