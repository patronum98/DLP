import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme, type Theme } from './theme';

/** Six colour families, darkest to lightest, like a phone calendar's palette. */
export const PALETTE: { name: string; shades: string[] }[] = [
  { name: '분홍', shades: ['#D2294F', '#E9506F', '#FF7F9C', '#FFD0DC', '#FFE3EA'] },
  { name: '빨강', shades: ['#C64A1B', '#E86A3F', '#FF9068', '#FFDAC0', '#FFEBD6'] },
  { name: '노랑', shades: ['#C38200', '#E0A000', '#F4BE16', '#F8E98C', '#F8F6BE'] },
  { name: '초록', shades: ['#187A6B', '#13A987', '#55C9A1', '#BEEDD2', '#DDF6DD'] },
  { name: '파랑', shades: ['#2846B0', '#3C72E2', '#6FA5FF', '#BCDAFF', '#DCEBFF'] },
  { name: '보라', shades: ['#6118C4', '#8042E6', '#B183FF', '#DDC6FF', '#EEDFFC'] },
];
const SHADE = ['진한', '', '중간', '연한', '아주 연한'];

export function colorName(hex?: string) {
  for (const f of PALETTE) {
    const i = f.shades.indexOf(hex ?? '');
    if (i >= 0) return `${SHADE[i] ? `${SHADE[i]} ` : ''}${f.name}`;
  }
  return '기본';
}

/** True for light colours, which need dark text on top. */
export function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

/** How an item is painted: its own colour, or the app's blue when it has none. */
export function itemColors(c: Theme, color?: string) {
  if (!color) return { solid: c.co, tint: c.coTint, onSolid: c.coInk };
  return { solid: color, tint: `${color}33`, onSolid: isLight(color) ? '#15161a' : '#ffffff' };
}

/** A small centred popup of colour squares. */
export function ColorPicker({ visible, value, onPick, onClose }: { visible: boolean; value?: string; onPick: (hex: string | undefined) => void; onClose: () => void }) {
  const c = useTheme();
  const pick = (v: string | undefined) => {
    onPick(v);
    onClose();
  };
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="닫기">
        {/* Inner Pressable swallows taps so touching the card does not close it. */}
        <Pressable style={[st.card, { backgroundColor: c.bg }]} onPress={() => {}}>
          <Text style={[st.h, { color: c.ink }]}>색상</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: !value }}
            accessibilityLabel="선택 안 함"
            onPress={() => pick(undefined)}
            style={[st.none, { borderColor: !value ? c.ink : c.line }]}
          >
            <View style={[st.noneBox, { borderColor: c.mute }]}>
              <View style={[st.slash, { backgroundColor: c.mute }]} />
            </View>
            <Text style={{ color: c.ink, fontSize: 14 }}>선택 안 함 (기본 색)</Text>
          </Pressable>
          {PALETTE.map((f) => (
            <View key={f.name} style={st.row}>
              {f.shades.map((hex, i) => {
                const on = hex === value;
                return (
                  <Pressable
                    key={hex}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${SHADE[i] ? `${SHADE[i]} ` : ''}${f.name}`}
                    onPress={() => pick(hex)}
                    hitSlop={3}
                    style={[st.swatch, { backgroundColor: hex }, on && { borderWidth: 3, borderColor: c.ink }]}
                  >
                    {on && <Text style={{ color: isLight(hex) ? '#15161a' : '#fff', fontWeight: '800', fontSize: 16 }}>✓</Text>}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0006', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 340, borderRadius: 18, padding: 18, gap: 10 },
  h: { fontSize: 18, fontWeight: '800', marginBottom: 2 },
  none: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 10, marginBottom: 4 },
  noneBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  slash: { width: 34, height: 1.5, transform: [{ rotate: '-45deg' }] },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  swatch: { width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
