import { useEffect, useRef, useState } from 'react';
import { LayoutAnimation, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlansFor, useScheduledDays } from '../lib/store';
import { addDays, fromYmd, pad, today, WEEKDAY } from '../lib/time';
import type { Item } from '../lib/types';
import { MenuButton } from './AppMenu';
import { itemColors } from './ColorPicker';
import { useTheme, type Theme } from './theme';

/**
 * How much calendar the top of the Today screen shows. Pull down for more, push up for less:
 * day (just the date) → week → month → full (the whole screen, with each day's plans written in).
 */
export type CalMode = 'day' | 'week' | 'month' | 'full';
const ORDER: CalMode[] = ['day', 'week', 'month', 'full'];

export function WeekStrip({ selected, onPick, mode, onModeChange }: { selected: string; onPick: (d: string) => void; mode: CalMode; onModeChange: (m: CalMode) => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const marked = useScheduledDays();
  const t = today();
  const [month, setMonth] = useState(selected.slice(0, 7));
  const [gridH, setGridH] = useState(0);
  useEffect(() => setMonth(selected.slice(0, 7)), [selected]);

  const monthly = mode === 'month' || mode === 'full';
  const go = (m: CalMode) => {
    if (m === mode) return;
    if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (m === 'month' || m === 'full') setMonth(selected.slice(0, 7));
    onModeChange(m);
  };
  const deeper = (n: 1 | -1) => go(ORDER[Math.min(3, Math.max(0, ORDER.indexOf(mode) + n))]);
  const shiftMonth = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };
  const step = (n: number) => (monthly ? shiftMonth(n) : onPick(addDays(selected, mode === 'day' ? n : 7 * n)));
  const pick = (d: string) => {
    onPick(d);
    if (monthly) go('week');
  };

  // One gesture for the whole strip: sideways moves time, down shows more calendar, up less.
  // Sideways is taken in the capture phase so the day cells and the screen swipe (SwipeNav) never get it.
  const live = useRef({ step, deeper });
  live.current = { step, deeper };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy),
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 18 || Math.abs(g.dy) > 14,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > Math.abs(g.dy)) {
          if (g.dx < -40) live.current.step(1);
          else if (g.dx > 40) live.current.step(-1);
        } else if (g.dy > 30) live.current.deeper(1);
        else if (g.dy < -30) live.current.deeper(-1);
      },
    }),
  ).current;

  // The rows to draw: none, one week, or every week touching the shown month.
  let rows: string[][] = [];
  const shown = monthly ? fromYmd(`${month}-01`) : fromYmd(selected);
  if (monthly) {
    const first = `${month}-01`;
    const start = addDays(first, -fromYmd(first).getDay());
    const daysInMonth = new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((fromYmd(first).getDay() + daysInMonth) / 7);
    rows = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
  } else if (mode === 'week') {
    const sunday = addDays(selected, -fromYmd(selected).getDay());
    rows = [Array.from({ length: 7 }, (_, i) => addDays(sunday, i))];
  }
  const plans = usePlansFor(mode === 'full' ? rows.flat() : []);

  const sel = fromYmd(selected);
  const title = mode === 'day' ? `${sel.getMonth() + 1}월 ${sel.getDate()}일 ${WEEKDAY[sel.getDay()]}요일${selected === t ? ' · 오늘' : ''}` : `${shown.getFullYear()}년 ${shown.getMonth() + 1}월`;

  return (
    <View {...pan.panHandlers} style={[st.wrap, { paddingTop: insets.top + 4, backgroundColor: c.bg, borderBottomColor: c.line }, mode === 'full' && { flex: 1 }]}>
      <View style={st.top}>
        <View style={{ width: 44 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'week' ? '달력 펼치기' : mode === 'day' ? '주간 달력 보기' : '달력 접기'}
          onPress={() => go(mode === 'week' ? 'month' : 'week')}
          style={({ pressed }) => [st.titleBtn, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[st.title, { color: c.ink }]}>{title}</Text>
        </Pressable>
        <MenuButton />
      </View>

      {mode !== 'day' && (
        <View style={st.row}>
          {[...WEEKDAY].map((w, i) => (
            <Text key={w} style={[st.wd, { color: i === 0 ? c.ph : i === 6 ? c.co : c.mute }]}>
              {w}
            </Text>
          ))}
        </View>
      )}

      {mode === 'full' ? (
        <View style={{ flex: 1 }} onLayout={(e) => setGridH(e.nativeEvent.layout.height)}>
          {rows.map((week) => (
            <View key={week[0]} style={[st.row, { flex: 1, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              {week.map((d, i) => (
                <FullDay
                  key={d}
                  d={d}
                  i={i}
                  c={c}
                  selected={d === selected}
                  isToday={d === t}
                  faded={d.slice(0, 7) !== month}
                  plans={plans[d] ?? []}
                  fit={Math.max(0, Math.floor((gridH / rows.length - 26) / 17))}
                  onPress={() => pick(d)}
                />
              ))}
            </View>
          ))}
        </View>
      ) : (
        rows.map((week) => (
          <View key={week[0]} style={st.row}>
            {week.map((d, i) => (
              <Day key={d} d={d} i={i} c={c} selected={d === selected} isToday={d === t} marked={marked.has(d)} faded={monthly && d.slice(0, 7) !== month} onPress={() => pick(d)} />
            ))}
          </View>
        ))
      )}

      <Pressable accessibilityRole="button" accessibilityLabel={mode === 'full' ? '달력 줄이기' : '달력 더 보기'} onPress={() => deeper(mode === 'full' ? -1 : 1)} hitSlop={8} style={st.handleZone}>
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

/** A day in the full-screen calendar: the date and as many plan titles as fit, then "+n". */
function FullDay({
  d,
  i,
  c,
  selected,
  isToday,
  faded,
  plans,
  fit,
  onPress,
}: {
  d: string;
  i: number;
  c: Theme;
  selected: boolean;
  isToday: boolean;
  faded: boolean;
  plans: Item[];
  fit: number;
  onPress: () => void;
}) {
  const date = fromYmd(d);
  const show = plans.length > fit ? plans.slice(0, Math.max(0, fit - 1)) : plans;
  const more = plans.length - show.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${date.getMonth() + 1}월 ${date.getDate()}일${plans.length ? `, 일정 ${plans.length}개: ${plans.map((p) => p.t).join(', ')}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [st.fullCell, { opacity: faded ? 0.4 : 1, backgroundColor: pressed ? c.soft : 'transparent' }]}
    >
      <View style={[st.fullNum, selected && { backgroundColor: c.co }, !selected && isToday && { borderWidth: 1.5, borderColor: c.co }]}>
        <Text style={{ color: selected ? c.coInk : i === 0 ? c.ph : i === 6 ? c.co : c.ink, fontSize: 12, fontWeight: selected || isToday ? '800' : '600' }}>{date.getDate()}</Text>
      </View>
      {show.map((p) => (
        <Text key={p.id} numberOfLines={1} style={[st.chip, { backgroundColor: itemColors(c, p.color).tint, borderLeftColor: itemColors(c, p.color).solid, color: c.ink }]}>
          {p.t}
        </Text>
      ))}
      {more > 0 && <Text style={[st.more, { color: c.mute }]}>+{more}</Text>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  wrap: { paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'center' },
  titleBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  row: { flexDirection: 'row' },
  wd: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2, minHeight: 50 },
  num: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  fullCell: { flex: 1, paddingHorizontal: 1, paddingTop: 2, overflow: 'hidden' },
  fullNum: { alignSelf: 'center', minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  chip: { fontSize: 10, fontWeight: '600', borderLeftWidth: 2, borderRadius: 3, paddingHorizontal: 2, paddingVertical: 1, marginBottom: 1, overflow: 'hidden' },
  more: { fontSize: 10, fontWeight: '700', textAlign: 'center' },
  handleZone: { alignItems: 'center', paddingTop: 2, paddingBottom: 8 },
  handle: { width: 36, height: 4, borderRadius: 2 },
});
