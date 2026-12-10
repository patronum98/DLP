import { router, usePathname, type Href } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from './theme';

const ITEMS: { href: Href; path: string; icon: string; label: string }[] = [
  { href: '/', path: '/', icon: '◷', label: '오늘' },
  { href: '/plan' as Href, path: '/plan', icon: '☑', label: '계획하기' },
  { href: '/review', path: '/review', icon: '✎', label: '피드백' },
  { href: '/settings', path: '/settings', icon: '⚙', label: '설정' },
];

/** The ☰ button at the top right of every screen; it replaces the bottom tab bar. */
export function MenuButton() {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="메뉴" onPress={() => setOpen(true)} hitSlop={4} style={({ pressed }) => [st.btn, { opacity: pressed ? 0.5 : 1 }]}>
        <View style={[st.bar, { backgroundColor: c.ink }]} />
        <View style={[st.bar, { backgroundColor: c.ink }]} />
        <View style={[st.bar, { backgroundColor: c.ink }]} />
      </Pressable>
      {open && <Menu onClose={() => setOpen(false)} />}
    </>
  );
}

function Menu({ onClose }: { onClose: () => void }) {
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" visible onRequestClose={onClose}>
      <SafeAreaProvider>
        <MenuBody onClose={onClose} />
      </SafeAreaProvider>
    </Modal>
  );
}

function MenuBody({ onClose }: { onClose: () => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  return (
    <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="메뉴 닫기">
      <View style={[st.panel, { top: insets.top + 52, backgroundColor: c.bg, borderColor: c.line }]}>
        {ITEMS.map((it) => {
          const here = path === it.path;
          return (
            <Pressable
              key={it.path}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: here }}
              onPress={() => {
                onClose();
                if (!here) router.navigate(it.href);
              }}
              style={({ pressed }) => [st.item, { backgroundColor: here ? c.coTint : pressed ? c.soft : 'transparent' }]}
            >
              <Text style={[st.icon, { color: here ? c.co : c.mute }]}>{it.icon}</Text>
              <Text style={{ color: here ? c.co : c.ink, fontSize: 16, fontWeight: here ? '800' : '600' }}>{it.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { width: 20, height: 2, borderRadius: 1 },
  scrim: { flex: 1, backgroundColor: '#0003' },
  panel: {
    position: 'absolute',
    right: 12,
    minWidth: 180,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16, marginHorizontal: 6, borderRadius: 10 },
  icon: { fontSize: 18, fontWeight: '800', width: 22, textAlign: 'center' },
});
