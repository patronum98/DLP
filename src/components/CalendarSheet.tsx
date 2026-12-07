import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { fromYmd, pad, today, WEEKDAY } from '../lib/time';
import { useTheme } from './theme';

/** Dates (YYYY-MM-DD) that have anything saved, read from the per-day storage keys. */
export async function recordedDays(): Promise<Set<string>> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    return new Set(keys.filter((k) => k.startsWith('day:')).map((k) => k.slice(4)));
  } catch {
    return new Set();
  }
}

/** Month grid that opens from the date in the header. Weeks start on Sunday. */
export function CalendarSheet({ visible, selected, onPick, onClose }: { visible: boolean; selected: string; onPick: (d: string) => void; onClose: () => void }) {
  const c = useTheme();
  const [month, setMonth] = useState(() => selected.slice(0, 7));
  const [recorded, setRecorded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!visible) return;
    setMonth(selected.slice(0, 7));
    recordedDays().then(setRecorded);
  }, [visible, selected]);

  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`),
  ];
  while (cells.length % 7) cells.push(null);
  const shift = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };
  const t = today();

  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="닫기">
        {/* Inner Pressable swallows taps so touching the card does not close it. */}
        <Pressable style={[st.card, { backgroundColor: c.bg }]} onPress={() => {}}>
          <View style={st.head}>
            <NavBtn label="‹" onPress={() => shift(-1)} color={c.ink} border={c.line} />
            <Text style={[st.title, { color: c.ink }]}>
              {y}년 {m}월
            </Text>
            <NavBtn label="›" onPress={() => shift(1)} color={c.ink} border={c.line} />
          </View>
          <View style={st.row}>
            {[...WEEKDAY].map((w, i) => (
              <Text key={w} style={[st.wd, { color: i === 0 ? c.ph : c.mute }]}>
                {w}
              </Text>
            ))}
          </View>
          {Array.from({ length: cells.length / 7 }, (_, r) => (
            <View key={r} style={st.row}>
              {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
                if (!d) return <View key={`e${i}`} style={st.cell} />;
                const isSel = d === selected;
                const isToday = d === t;
                return (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    accessibilityLabel={`${fromYmd(d).getMonth() + 1}월 ${fromYmd(d).getDate()}일${recorded.has(d) ? ', 기록 있음' : ''}`}
                    onPress={() => {
                      onPick(d);
                      onClose();
                    }}
                    style={st.cell}
                  >
                    <View style={[st.day, isSel && { backgroundColor: c.co }, !isSel && isToday && { borderWidth: 1.5, borderColor: c.co }]}>
                      <Text style={{ color: isSel ? c.coInk : i === 0 ? c.ph : c.ink, fontWeight: isSel || isToday ? '800' : '500', fontSize: 15 }}>{Number(d.slice(8))}</Text>
                    </View>
                    <View style={[st.dot, { backgroundColor: recorded.has(d) ? c.co : 'transparent' }]} />
                  </Pressable>
                );
              })}
            </View>
          ))}
          <View style={st.foot}>
            <Text style={{ color: c.mute, fontSize: 13 }}>점: 기록이 있는 날</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onPick(t);
                onClose();
              }}
              style={[st.todayBtn, { backgroundColor: c.co }]}
            >
              <Text style={{ color: c.coInk, fontWeight: '700' }}>오늘로</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function NavBtn({ label, onPress, color, border }: { label: string; onPress: () => void; color: string; border: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label === '‹' ? '이전 달' : '다음 달'} onPress={onPress} style={[st.nav, { borderColor: border }]}>
      <Text style={{ color, fontSize: 20 }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0007', justifyContent: 'center', padding: 16 },
  card: { borderRadius: 18, padding: 16, width: '100%', maxWidth: 420, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { fontSize: 20, fontWeight: '800' },
  nav: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  wd: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '700', paddingVertical: 6 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, minHeight: 48 },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  todayBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
