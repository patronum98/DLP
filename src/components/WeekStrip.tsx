import { useEffect, useRef, useState } from 'react';
import { LayoutAnimation, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useScheduledDays } from '../lib/store';
import { addDays, fromYmd, pad, today, WEEKDAY } from '../lib/time';
import { useTheme, type Theme } from './theme';

/**
 * The top of the Today screen. Folded, it shows the week around the selected day; pulled down
 * (or the title or the handle tapped) it opens into the whole month, and pushing up folds it again.
 * Sideways swipes or ‹ › move a week, or a month when open. Tapping a day opens it and folds the month.
 */
export function WeekStrip({ selected, onPick, onOpenChange }: { selected: string; onPick: (d: string) => void; onOpenChange?: (open: boolean) => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const marked = useScheduledDays();
  const t = today();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(selected.slice(0, 7));
  useEffect(() => setMonth(selected.slice(0, 7)), [selected]);

  const animate = () => {
    if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  };
  const setOpenAnimated = (v: boolean) => {
    animate();
    if (v) setMonth(selected.slice(0, 7));
    setOpen(v);
    onOpenChange?.(v);
  };
  const shiftMonth = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };
  const step = (n: number) => (open ? shiftMonth(n) : onPick(addDays(selected, 7 * n)));
  const pick = (d: string) => {
    onPick(d);
    if (open) setOpenAnimated(false);
  };

  // One gesture for the whole strip: sideways moves time, down opens the month, up folds it.
  const live = useRef({ open, step, setOpenAnimated });
  live.current = { open, step, setOpenAnimated };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 18 || Math.abs(g.dy) > 14,
      onPanResponderRelease: (_, g) => {
        const { open: isOpen, step: go, setOpenAnimated: setO } = live.current;
        if (Math.abs(g.dx) > Math.abs(g.dy)) {
          if (g.dx < -40) go(1);
          else if (g.dx > 40) go(-1);
        } else if (g.dy > 30 && !isOpen) setO(true);
        else if (g.dy < -30 && isOpen) setO(false);
      },
    }),
  ).current;

  // The rows to draw: one week, or every week touching the shown month.
  let rows: string[][];
  const shown = open ? fromYmd(`${month}-01`) : fromYmd(selected);
  if (open) {
    const first = `${month}-01`;
    const start = addDays(first, -fromYmd(first).getDay());
    const daysInMonth = new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((fromYmd(first).getDay() + daysInMonth) / 7);
    rows = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
  } else {
    const sunday = addDays(selected, -fromYmd(selected).getDay());
    rows = [Array.from({ length: 7 }, (_, i) => addDays(sunday, i))];
  }

  return (
    <View {...pan.panHandlers} style={[st.wrap, { paddingTop: insets.top + 8, backgroundColor: c.bg, borderBottomColor: c.line }]}>
      <View style={st.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? '달력 접기' : '달력 펼치기'}
          onPress={() => setOpenAnimated(!open)}
          style={({ pressed }) => [st.month, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[st.monthText, { color: c.ink }]}>
            {shown.getFullYear()}년 {shown.getMonth() + 1}월
          </Text>
          <Text style={{ color: c.mute, fontSize: 14 }}> {open ? '▴' : '▾'}</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {selected !== t && (
          <Pressable accessibilityRole="button" onPress={() => pick(t)} style={({ pressed }) => [st.todayBtn, { borderColor: c.co, opacity: pressed ? 0.6 : 1 }]}>
            <Text style={{ color: c.co, fontWeight: '700', fontSize: 14 }}>오늘</Text>
          </Pressable>
        )}
        <Arrow label="‹" a11y={open ? '지난달' : '지난주'} onPress={() => step(-1)} color={c.ink} />
        <Arrow label="›" a11y={open ? '다음 달' : '다음 주'} onPress={() => step(1)} color={c.ink} />
      </View>

      <View style={st.row}>
        {[...WEEKDAY].map((w, i) => (
          <Text key={w} style={[st.wd, { color: i === 0 ? c.ph : i === 6 ? c.co : c.mute }]}>
            {w}
          </Text>
        ))}
      </View>
      {rows.map((week) => (
        <View key={week[0]} style={st.row}>
          {week.map((d, i) => (
            <Day key={d} d={d} i={i} c={c} selected={d === selected} isToday={d === t} marked={marked.has(d)} faded={open && d.slice(0, 7) !== month} onPress={() => pick(d)} />
          ))}
        </View>
      ))}

      <Pressable accessibilityRole="button" accessibilityLabel={open ? '달력 접기' : '달력 펼치기'} onPress={() => setOpenAnimated(!open)} hitSlop={8} style={st.handleZone}>
        <View style={[st.handle, { backgroundColor: c.line }]} />
      </Pressable>
    </View>
  );
}

function Day({ d, i, c, selected, isToday, marked, faded, onPress }: { d: string; i: number; c: Theme; selected: boolean; isToday: boolean; marked: boolean; faded: boolean; onPress: () => void }) {
  const date = fromYmd(d);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAY[i]}요일${marked ? ', 일정 있음' : ''}`}
      onPress={onPress}
      style={[st.cell, { opacity: faded ? 0.35 : 1 }]}
    >
      <View style={[st.num, selected && { backgroundColor: c.co }, !selected && isToday && { borderWidth: 1.5, borderColor: c.co }]}>
        <Text style={{ color: selected ? c.coInk : i === 0 ? c.ph : c.ink, fontSize: 17, fontWeight: selected || isToday ? '800' : '500', fontVariant: ['tabular-nums'] }}>{date.getDate()}</Text>
      </View>
      <View style={[st.dot, { backgroundColor: marked && !selected ? c.co : 'transparent' }]} />
    </Pressable>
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
  wrap: { paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  month: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 4 },
  monthText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  todayBtn: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  arrow: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  wd: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2, minHeight: 50 },
  num: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  handleZone: { alignItems: 'center', paddingTop: 2, paddingBottom: 8 },
  handle: { width: 36, height: 4, borderRadius: 2 },
});
