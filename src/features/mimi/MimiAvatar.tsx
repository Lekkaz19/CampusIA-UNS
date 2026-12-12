import { useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { Image, View, type ImageSourcePropType } from 'react-native';


export function MimiAvatar({ source, size = 48 }: { source?: ImageSourcePropType; size?: number }) {
  const { tones, colors } = useAppearance();
  const frame = { width: size, height: size, borderRadius: size / 2 };
  return source
    ? <Image source={source} style={frame} accessible={false} />
    : <View style={[frame, { backgroundColor: tones.navy[1], alignItems: 'center', justifyContent: 'center' }]}
        accessibilityElementsHidden importantForAccessibility="no">
        <Ionicons name="paw" size={size * 0.46} color={colors.navy} />
      </View>;
}
