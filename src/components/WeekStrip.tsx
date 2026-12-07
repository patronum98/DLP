import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { Gesture } from './Gesture';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { addDays, fromYmd, today, WEEKDAY } from '../lib/time';
import { recordedDays } from './CalendarSheet';
import { useTheme } from './theme';

/**
 * The top of the Today screen: the month (tap for the full calendar) and the week around the
 * selected day. Tap a day to open it; swipe sideways or use ‹ › to move a week.
 */
export function WeekStrip({ selected, onPick, onOpenCalendar }: { selected: string; onPick: (d: string) => void; onOpenCalendar: () => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [recorded, setRecorded] = useState<Set<string>>(new Set());
  const t = today();

  useEffect(() => {
    recordedDays().then(setRecorded);
  }, [selected]);

  const sel = fromYmd(selected);
  const sunday = addDays(selected, -sel.getDay());
  const days = Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
  const week = (n: number) => onPick(addDays(selected, 7 * n));

  const swipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-24, 24],
    failOffsetY: [-16, 16],
    onDeactivate: (e) => {
      if (e.translationX < -40) week(1);
      else if (e.translationX > 40) week(-1);
    },
  });

  return (
    <View style={[st.wrap, { paddingTop: insets.top + 8, backgroundColor: c.bg, borderBottomColor: c.line }]}>
      <View style={st.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="달력 열기" onPress={onOpenCalendar} style={({ pressed }) => [st.month, { opacity: pressed ? 0.6 : 1 }]}>
          <Text style={[st.monthText, { color: c.ink }]}>
            {sel.getFullYear()}년 {sel.getMonth() + 1}월
          </Text>
          <Text style={{ color: c.mute, fontSize: 14 }}> ▾</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {selected !== t && (
          <Pressable accessibilityRole="button" onPress={() => onPick(t)} style={({ pressed }) => [st.todayBtn, { borderColor: c.co, opacity: pressed ? 0.6 : 1 }]}>
            <Text style={{ color: c.co, fontWeight: '700', fontSize: 14 }}>오늘</Text>
          </Pressable>
        )}
        <Arrow label="‹" a11y="지난주" onPress={() => week(-1)} color={c.ink} />
        <Arrow label="›" a11y="다음 주" onPress={() => week(1)} color={c.ink} />
      </View>
      <Gesture gesture={swipe}>
        <View style={st.row}>
          {days.map((d, i) => {
            const isSel = d === selected;
            const isToday = d === t;
            const date = fromYmd(d);
            const weekdayColor = i === 0 ? c.ph : i === 6 ? c.co : c.mute;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={`${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAY[i]}요일${recorded.has(d) ? ', 기록 있음' : ''}`}
                onPress={() => onPick(d)}
                style={st.cell}
              >
                <Text style={[st.wd, { color: isSel ? c.co : weekdayColor }]}>{WEEKDAY[i]}</Text>
                <View style={[st.num, isSel && { backgroundColor: c.co }, !isSel && isToday && { borderWidth: 1.5, borderColor: c.co }]}>
                  <Text style={{ color: isSel ? c.coInk : i === 0 ? c.ph : c.ink, fontSize: 17, fontWeight: isSel || isToday ? '800' : '500', fontVariant: ['tabular-nums'] }}>{date.getDate()}</Text>
                </View>
                <View style={[st.dot, { backgroundColor: recorded.has(d) && !isSel ? c.co : 'transparent' }]} />
              </Pressable>
            );
          })}
        </View>
      </Gesture>
    </View>
  );
}

function Arrow({ label, a11y, onPress, color }: { label: string; a11y: string; onPress: () => void; color: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={4} style={({ pressed }) => [st.arrow, { opacity: pressed ? 0.5 : 1 }]}>
      <Text style={{ color, fontSize: 24 }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  month: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 4 },
  monthText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  todayBtn: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  arrow: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', marginTop: 2 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 4, minHeight: 64 },
  wd: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  num: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
});
