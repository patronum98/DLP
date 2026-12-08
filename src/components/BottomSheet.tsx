import { useRef, type ReactNode } from 'react';
import { Animated, Dimensions, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from './theme';

/**
 * Every panel that slides up from the bottom goes through here, so its buttons never end up under
 * the phone's navigation bar (back / home / recents).
 *
 * - The Modal draws edge to edge, and a SafeAreaProvider inside it measures the popup's own window:
 *   the screen's insets do not reach into a Modal reliably.
 * - On Android the bottom gap is never less than a three-button navigation bar, in case the
 *   measured inset comes back as 0.
 * - Dragging the panel down slides it away and closes it; a short drag springs back.
 */
const ANDROID_NAV_MIN = 48;

/** Set while a finger is on something that scrolls up and down inside a sheet (the time wheels), so that drag does not close the sheet. */
export const sheetDrag = { held: false };

export function BottomSheet({ onClose, children, style }: { onClose: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="slide" visible onRequestClose={onClose}>
      <SafeAreaProvider>
        <Body onClose={onClose} style={style}>
          {children}
        </Body>
      </SafeAreaProvider>
    </Modal>
  );
}

function Body({ onClose, children, style }: { onClose: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = Platform.OS === 'android' ? Math.max(insets.bottom, ANDROID_NAV_MIN) : insets.bottom;
  const y = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;

  const pan = useRef(
    PanResponder.create({
      // Only a clear downward drag; taps and sideways moves stay with the buttons and fields.
      onMoveShouldSetPanResponder: (_, g) => !sheetDrag.held && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 110 || g.vy > 0.9) {
          Animated.timing(y, { toValue: Dimensions.get('window').height, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start(() => close.current());
        } else {
          Animated.spring(y, { toValue: 0, useNativeDriver: Platform.OS !== 'web', bounciness: 0 }).start();
        }
      },
      onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: Platform.OS !== 'web', bounciness: 0 }).start(),
    }),
  ).current;

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="닫기" />
      <Animated.View {...pan.panHandlers} style={[st.sheet, { backgroundColor: c.bg, paddingBottom: 20 + bottom, transform: [{ translateY: y }] }, style]}>
        <View style={st.handleZone} accessibilityLabel="아래로 내려서 닫기">
          <View style={[st.handle, { backgroundColor: c.line }]} />
        </View>
        {children}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0006' },
  sheet: { paddingHorizontal: 20, paddingTop: 0, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  handleZone: { alignItems: 'center', paddingTop: 10, paddingBottom: 12 },
  handle: { width: 40, height: 5, borderRadius: 3 },
});
