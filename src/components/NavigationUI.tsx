import { Ionicons } from '@expo/vector-icons';
import type { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './CampusUI';
import { KeyboardViewport } from './KeyboardViewport';
import type { IconName } from './CampusUI';

export function IconAction({ label, icon, onPress, disabled, selected, busy }: {
  label: string; icon: IconName; onPress?: () => void; disabled?: boolean; selected?: boolean;
  busy?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled, selected, busy }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.iconAction, selected && styles.active,
      (pressed || disabled) && styles.muted]}>
    {busy ? <ActivityIndicator color={colors.navy} /> : <Ionicons name={icon} size={21} color={selected ? colors.white : colors.navy} />}
  </Pressable>;
}

export function SearchBar({ children }: PropsWithChildren) {
  return <View style={styles.searchBar}>
    <Ionicons name="search-outline" size={21} color={colors.navy} />
    {children}
  </View>;
}

export function BottomSheet({ visible, title, onClose, children, fullScreen = false, footer }: PropsWithChildren<{
  visible: boolean; title: string; onClose: () => void; fullScreen?: boolean; footer?: ReactNode;
}>) {
  const insets = useSafeAreaInsets();
  return <Modal transparent={!fullScreen} visible={visible} animationType="slide" onRequestClose={onClose}>
    <KeyboardViewport><View style={[styles.overlay, fullScreen ? { backgroundColor: colors.background } : { paddingTop: insets.top + 8 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar ventana" style={StyleSheet.absoluteFill}
        onPress={onClose} />
      <View accessibilityViewIsModal style={[styles.sheet, fullScreen && { flex: 1, maxHeight: '100%', borderRadius: 0 },
        { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.handle} />
        <View style={styles.sheetHeading}>
          <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
          <IconAction label="Cerrar" icon="close" onPress={onClose} />
        </View>
        <ScrollView style={fullScreen ? undefined : styles.adaptiveScroll} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetContent}>
          {children}
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </View>
    </View></KeyboardViewport>
  </Modal>;
}

const styles = StyleSheet.create({
  iconAction: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.white,
    borderColor: colors.border, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: colors.navy, borderColor: colors.navy },
  muted: { opacity: 0.6 },
  searchBar: { paddingHorizontal: 13, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 9,
    borderRadius: 16, backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#14243866' },
  sheet: { maxHeight: '92%', backgroundColor: colors.background, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 16, paddingTop: 7 },
  adaptiveScroll: { flexGrow: 0, flexShrink: 1 },
  footer: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 9 },
  handle: { alignSelf: 'center', width: 35, height: 4, backgroundColor: colors.border, borderRadius: 4 },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5, paddingBottom: 8 },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 21, fontWeight: '800' },
  sheetContent: { gap: 9, paddingBottom: 5 },
});
