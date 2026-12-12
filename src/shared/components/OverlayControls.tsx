import { themed, useAppearance } from '../theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import type { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardViewport } from './KeyboardViewport';
import { useSheetDialog } from './CampusDialog';
import { IconName } from './CampusUI';


export function IconAction({ label, icon, onPress, disabled, selected, busy }: {
  label: string; icon: IconName; onPress?: () => void; disabled?: boolean; selected?: boolean;
  busy?: boolean;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled, selected, busy }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.iconAction, selected && styles.active,
      (pressed || disabled) && styles.muted]}>
    {busy ? <ActivityIndicator color={colors.navy} /> : <Ionicons name={icon} size={21} color={selected ? colors.onAccent : colors.navy} />}
  </Pressable>;
}

export function SearchControls({ field, action }: { field: ReactNode; action: ReactNode }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
    <View style={{ flex: 1 }}><SearchBar>{field}</SearchBar></View>
    {action}
  </View>;
}

export function SearchBar({ children }: PropsWithChildren) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  return <View style={styles.searchBar}>
    <Ionicons name="search-outline" size={18} color={colors.navy} />
    {children}
  </View>;
}

export function BottomSheet({ visible, title, subtitle, onClose, children, fullScreen = false, footer, compact = false,
  dismissDisabled = false, closeLabel = 'Cerrar acciones' }: PropsWithChildren<{
  visible: boolean; title: string; subtitle?: string; onClose: () => void; fullScreen?: boolean; footer?: ReactNode;
  compact?: boolean; dismissDisabled?: boolean; closeLabel?: string;
}>) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  const insets = useSafeAreaInsets();
  const dialog = useSheetDialog(visible);
  function dismiss() {
    if (dialog) { dialog.dismiss(); return; }
    if (!dismissDisabled) onClose();
  }
  return <Modal transparent={!fullScreen} visible={visible} animationType="slide" onRequestClose={dismiss}>
    <KeyboardViewport><View style={[styles.overlay, compact && styles.compactOverlay,
      fullScreen ? { backgroundColor: colors.background } :
        { paddingTop: insets.top + 8, ...(dialog ? { backgroundColor: 'transparent' } : {}) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar ventana" style={StyleSheet.absoluteFill}
        disabled={dismissDisabled} onPress={dismiss} />
      <View accessibilityViewIsModal accessibilityElementsHidden={!!dialog}
        importantForAccessibility={dialog ? 'no-hide-descendants' : 'auto'} style={[styles.sheet, compact && styles.compactSheet,
        fullScreen && { flex: 1, maxHeight: '100%', borderRadius: 0 },
        { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.handle} />
        <View style={[styles.sheetHeading, compact && styles.compactHeading]}>
          {subtitle ? <View style={styles.headingCopy}>
            <Text accessibilityRole="header" style={[styles.sheetTitleText, compact && styles.compactTitle]}>{title}</Text>
            <Text style={styles.sheetSubtitle}>{subtitle}</Text>
          </View> : <Text accessibilityRole="header" numberOfLines={compact ? 3 : undefined}
            style={[styles.sheetTitle, compact && styles.compactTitle]}>{title}</Text>}
          {compact ? <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} accessibilityState={{ disabled: dismissDisabled }}
            disabled={dismissDisabled} onPress={dismiss} style={({ pressed }) => [styles.close, pressed && styles.muted]}>
            <Ionicons name="close" size={20} color={colors.muted} />
          </Pressable> : <IconAction label="Cerrar" icon="close" disabled={dismissDisabled} onPress={dismiss} />}
        </View>
        <ScrollView style={fullScreen ? undefined : styles.adaptiveScroll} keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.sheetContent, compact && styles.compactContent]}>
          {children}
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </View>
    </View>{dialog?.content}</KeyboardViewport>
  </Modal>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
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
  headingCopy: { flex: 1, gap: 4, paddingVertical: 5 },
  sheetTitleText: { color: colors.text, fontSize: 21, fontWeight: '800' },
  sheetSubtitle: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  sheetContent: { gap: 9, paddingBottom: 5 },
  compactOverlay: { backgroundColor: '#14243852' },
  compactSheet: { maxHeight: '78%', backgroundColor: colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  compactHeading: { paddingBottom: 3, marginTop: 2 },
  compactTitle: { fontSize: 18, lineHeight: 23 },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  compactContent: { gap: 10, paddingBottom: 10 },
}));
