import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';

import { addDays, fromYmd, pad, WEEKDAY } from '../lib/time';
import { sheetDrag } from './BottomSheet';
import { useTheme } from './theme';

/** "26. 12. 9.(수)" */
export function dateLabel(date: string) {
  const d = fromYmd(date);
  return `${String(d.getFullYear()).slice(2)}. ${d.getMonth() + 1}. ${d.getDate()}.(${WEEKDAY[d.getDay()]})`;
}

/** "오전 10:00", "오후 12:00" (minutes within one day). */
export function timeLabel(min: number) {
  const h = Math.floor(min / 60) % 24;
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(min % 60)}`;
}

/** Whole days from a to b. */
export const dayDiff = (a: string, b: string) => Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 864e5);

/** A date and minute, `n` minutes from midnight of `base` (n may be negative or past one day). */
export function fromAbs(base: string, n: number) {
  const days = Math.floor(n / 1440);
  return { date: addDays(base, days), min: n - days * 1440 };
}

/**
 * Year · month · day · 오전/오후 · hour · minute wheels, like a phone calendar's picker.
 * Built from plain ScrollViews so it works the same on Android, iPhone and the web preview.
 */
export function DateTimeWheel({
  date,
  min,
  onChange,
  dateOnly = false,
  timeOnly = false,
}: {
  date: string;
  min: number;
  onChange: (date: string, min: number) => void;
  dateOnly?: boolean;
  /** Just 오전/오후 · hour · minute (a daily reminder's time). */
  timeOnly?: boolean;
}) {
  const c = useTheme();
  const d = fromYmd(date);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => thisYear - 2 + i);
  if (!years.includes(y)) (years.push(y), years.sort((a, b) => a - b));
  const dim = (yy: number, mm: number) => new Date(yy, mm, 0).getDate();
  const setDate = (yy: number, mm: number, dd: number) => onChange(`${yy}-${pad(mm)}-${pad(Math.min(dd, dim(yy, mm)))}`, min);

  const h = Math.floor(min / 60);
  const mi = min % 60;
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!minutes.includes(mi)) (minutes.push(mi), minutes.sort((a, b) => a - b));
  const setTime = (hh: number, mm: number) => onChange(date, hh * 60 + mm);

  return (
    <View style={st.box}>
      <View pointerEvents="none" style={[st.band, { backgroundColor: c.soft }]} />
      {!timeOnly && (
        <>
          <Wheel flex={1.15} value={y} items={years.map((v) => ({ v, label: `${v}` }))} onChange={(v) => setDate(v, m, day)} a11y="연도" />
          <Wheel flex={0.9} value={m} items={Array.from({ length: 12 }, (_, i) => ({ v: i + 1, label: `${i + 1}월` }))} onChange={(v) => setDate(y, v, day)} a11y="월" />
          <Wheel
            flex={1.3}
            value={day}
            items={Array.from({ length: dim(y, m) }, (_, i) => ({ v: i + 1, label: `${i + 1}일 ${WEEKDAY[new Date(y, m - 1, i + 1).getDay()]}` }))}
            onChange={(v) => setDate(y, m, v)}
            a11y="일"
          />
        </>
      )}
      {!dateOnly && (
        <>
          <Wheel
            flex={0.95}
            value={h < 12 ? 0 : 1}
            items={[
              { v: 0, label: '오전' },
              { v: 1, label: '오후' },
            ]}
            onChange={(v) => setTime((h % 12) + 12 * v, mi)}
            a11y="오전 오후"
          />
          <Wheel
            flex={0.7}
            value={h % 12 || 12}
            items={Array.from({ length: 12 }, (_, i) => ({ v: i + 1, label: `${i + 1}` }))}
            onChange={(v) => setTime((v % 12) + (h < 12 ? 0 : 12), mi)}
            a11y="시"
          />
          <Wheel flex={0.7} value={mi} items={minutes.map((v) => ({ v, label: pad(v) }))} onChange={(v) => setTime(h, v)} a11y="분" />
        </>
      )}
    </View>
  );
}

const ROW = 40;
const SHOW = 5;

/** One scrolling column. It settles on the row nearest the middle; tapping a row picks it too. */
function Wheel({ items, value, onChange, flex, a11y }: { items: { v: number; label: string }[]; value: number; onChange: (v: number) => void; flex: number; a11y: string }) {
  const c = useTheme();
  const ref = useRef<ScrollViewInstance>(null);
  const idx = Math.max(
    0,
    items.findIndex((i) => i.v === value),
  );
  const lastY = useRef(idx * ROW);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const live = useRef({ items, idx, onChange });
  live.current = { items, idx, onChange };

  // Follow outside changes (the end moving with the start, a shorter month), unless a finger is on it.
  useEffect(() => {
    if (settle.current) return;
    if (Math.abs(lastY.current - idx * ROW) > 0.5) ref.current?.scrollTo({ y: idx * ROW, animated: false });
  }, [idx, items.length]);
  useEffect(() => () => clearTimeout(settle.current), []);

  const land = () => {
    settle.current = undefined;
    const { items: list, idx: cur, onChange: set } = live.current;
    const i = Math.min(list.length - 1, Math.max(0, Math.round(lastY.current / ROW)));
    if (Math.abs(lastY.current - i * ROW) > 0.5) ref.current?.scrollTo({ y: i * ROW, animated: true });
    if (i !== cur) set(list[i].v);
  };

  return (
    <View
      style={{ flex, height: ROW * SHOW }}
      onTouchStart={() => (sheetDrag.held = true)}
      onTouchEnd={() => (sheetDrag.held = false)}
      onTouchCancel={() => (sheetDrag.held = false)}
      accessibilityLabel={`${a11y}: ${items[idx]?.label ?? ''}`}
    >
      <ScrollView
        ref={ref}
        // contentOffset is not honoured everywhere (the browser build), so place the row once laid out.
        onLayout={() => {
          lastY.current = idx * ROW;
          ref.current?.scrollTo({ y: idx * ROW, animated: false });
        }}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: idx * ROW }}
        contentContainerStyle={{ paddingVertical: ROW * Math.floor(SHOW / 2) }}
        scrollEventThrottle={16}
        onScroll={(e) => {
          lastY.current = e.nativeEvent.contentOffset.y;
          clearTimeout(settle.current);
          settle.current = setTimeout(land, 140);
        }}
      >
        {items.map((it, i) => {
          const far = Math.abs(i - idx);
          return (
            <Pressable key={it.v} accessibilityRole="button" accessibilityLabel={`${a11y} ${it.label}`} onPress={() => ref.current?.scrollTo({ y: i * ROW, animated: true })} style={st.row}>
              <Text
                numberOfLines={1}
                style={{ fontSize: 19, fontVariant: ['tabular-nums'], color: far === 0 ? c.ink : c.mute, opacity: far === 0 ? 1 : far === 1 ? 0.75 : 0.4, fontWeight: far === 0 ? '700' : '400' }}
              >
                {it.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  box: { flexDirection: 'row', height: ROW * SHOW, marginTop: 6 },
  band: { position: 'absolute', left: 0, right: 0, top: ROW * Math.floor(SHOW / 2), height: ROW, borderRadius: 12 },
  row: { height: ROW, alignItems: 'center', justifyContent: 'center' },
});
