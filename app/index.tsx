import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../src/shared/components/CampusUI';
import { useCampus } from '../src/features/auth/session';
import { ConnectionStatus } from '../src/shared/components/BackendConnection';

export default function Welcome() {
  const { authPhase, ready } = useCampus();
  const [focused, setFocused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [pulses] = useState(() => [new Animated.Value(0), new Animated.Value(0)]);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));

  useEffect(() => {
    let pending = true;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      pending = false;
      setReduceMotion(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (pending) setReduceMotion(enabled);
    }, () => {});
    return () => {
      pending = false;
      listener.remove();
    };
  }, []);

  useEffect(() => {
    if (!focused || reduceMotion) return;
    const animations = pulses.map(pulse => {
      pulse.setValue(0);
      return Animated.loop(Animated.timing(pulse, {
        toValue: 1,
        duration: 2600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
        isInteraction: false,
      }));
    });
    animations[0].start();
    const secondRing = setTimeout(() => animations[1].start(), 1300);
    return () => {
      clearTimeout(secondRing);
      animations.forEach(animation => animation.stop());
    };
  }, [focused, pulses, reduceMotion]);

  const authenticated = authPhase === 'authenticated';
  return (
    <SafeAreaView style={styles.root}>
      {focused && <StatusBar style="light" />}
      <View style={styles.brand}>
        <View style={styles.logo} accessible={false} importantForAccessibility="no-hide-descendants">
          {reduceMotion ? <View style={styles.staticRing} /> : pulses.map((pulse, index) => (
            <Animated.View key={index} pointerEvents="none" style={[styles.ring, {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.7] }) }],
            }]} />
          ))}
          <View style={styles.pin}>
            <Ionicons name="location" size={46} color={colors.red} />
          </View>
        </View>
        <Text style={styles.uns}>UNS</Text>
        <Text style={styles.title}>Campus<Text style={styles.accent}>IA</Text></Text>
        <Text style={styles.tagline}>Explora · Encuentra · Conéctate</Text>
      </View>
      <View style={styles.footer}>
        <Text style={styles.description}>Aulas, pabellones y servicios de la Universidad Nacional del Santa.</Text>
        <ConnectionStatus />
        <Pressable accessibilityRole="button" accessibilityState={{ busy: !ready, disabled: !ready }} disabled={!ready}
          onPress={() => authenticated ? router.replace('/(tabs)/map') : router.push('/access')} style={styles.start}>
          <Text style={styles.startText}>{!ready ? 'Comprobando sesión…' : authenticated ? 'Continuar' : 'Comenzar'}</Text>
          {!ready ? <ActivityIndicator color={colors.red} /> : <Ionicons name="arrow-forward" size={20} color={colors.red} />}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.darkRed, paddingHorizontal: 27 },
  brand: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  logo: { width: 150, height: 150, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  ring: { position: 'absolute', width: 86, height: 86, borderRadius: 43, borderWidth: 2, borderColor: '#FFFFFFB3' },
  staticRing: { position: 'absolute', width: 124, height: 124, borderRadius: 62, borderWidth: 1, borderColor: '#FFFFFF65' },
  pin: { width: 86, height: 86, borderRadius: 43, backgroundColor: colors.white,
    justifyContent: 'center', alignItems: 'center', elevation: 4,
    shadowColor: colors.darkRed, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 8 },
  uns: { color: '#FFD5DD', letterSpacing: 6, fontSize: 16, fontWeight: '900' },
  title: { color: colors.white, fontSize: 56, fontWeight: '900', letterSpacing: -2 },
  accent: { color: '#FFD5DD' },
  tagline: { color: '#FFD5DD', fontSize: 15, fontWeight: '700' },
  footer: { gap: 16, paddingBottom: 24 },
  description: { color: colors.white, textAlign: 'center', fontSize: 15, lineHeight: 22 },
  start: { minHeight: 52, alignItems: 'center', justifyContent: 'center', flexDirection: 'row',
    gap: 9, backgroundColor: colors.white, borderRadius: 15 },
  startText: { color: colors.red, fontSize: 16, fontWeight: '900' },
});
