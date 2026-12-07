import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
// Gesture-handler's ScrollView lets a pinch on the timeline take over from scrolling.
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarSheet } from '../components/CalendarSheet';
import { ItemSheet } from '../components/ItemSheet';
import { Timeline } from '../components/Timeline';
import { useTheme } from '../components/theme';
import { run } from '../lib/commands';
import { setSelected, useSelected } from '../lib/selected';
import { stats } from '../lib/stats';
import { saveDay, useDay } from '../lib/store';
import { syncDay } from '../lib/sync';
import { addDays, fm, fromYmd, today, WEEKDAY } from '../lib/time';
import type { Day, Item, Kind } from '../lib/types';

const EXAMPLES = [
  '3시 운동 @헬스장 버스',
  '오전 10시-12시 회의 @회사',
  '실제 2시-4시 공부 @도서관',
  '폰 10시 유튜브 40분',
  '운동 완료',
  '독서 못함',
  '운동 5시로 변경',
  '3시 운동 삭제',
  '내일 9시 병원',
  '메모 우유 사기',
];

export default function Today() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const date = useSelected();
  const [day] = useDay(date);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean; undo?: { date: string; day: Day } } | null>(null);
  const [edit, setEdit] = useState<{ kind: Kind; item: Item; isNew?: boolean } | null>(null);
  const [calendar, setCalendar] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Scroll bookkeeping so zooming the timeline keeps the same moment on screen.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const viewH = useRef(0);
  const outerY = useRef(0);
  const innerY = useRef(0);
  const zoomStep = (ratio: number, focal: number | null, bodyY: number) => {
    const fy = focal ?? Math.max(0, scrollY.current + viewH.current / 2 - outerY.current - innerY.current - bodyY);
    const y = Math.max(0, scrollY.current + fy * (ratio - 1));
    scrollY.current = y;
    requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
  };

  const S = stats(day, date);

  const sync = useCallback(() => {
    syncDay(date)
      .then((r) => setSyncNote(r.note ?? ''))
      .catch(() => setSyncNote('자동 기록을 불러오지 못했어요.'));
  }, [date]);

  // Pull in location and screen time whenever this screen or the app comes to the front.
  useFocusEffect(sync);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, [sync]);

  const show = (t: NonNullable<typeof toast>) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), t.err ? 5000 : 7000);
  };

  const submit = async () => {
    const text = q.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const r = await run(text, date);
      if (r.ok) setQ('');
      if (r.date !== date) setSelected(r.date);
      show({ msg: r.msg, err: !r.ok, undo: r.undo ? { date: r.date, day: r.undo } : undefined });
    } catch (e) {
      show({ msg: e instanceof Error ? e.message : '처리하지 못했어요.', err: true });
    } finally {
      setBusy(false);
    }
  };

  const d = fromYmd(date);
  const stops = routeStops(day.act);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
        onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
      >
        <View style={[st.band, { backgroundColor: c.band, paddingTop: insets.top + 14 }]}>
          <View style={st.bandRow}>
            <View style={{ flex: 1 }}>
              <Text style={st.h1}>하루 기록장</Text>
              <View style={st.nav}>
                <NavBtn label="‹" onPress={() => setSelected(addDays(date, -1))} />
                <Pressable accessibilityRole="button" accessibilityLabel="달력 열기" onPress={() => setCalendar(true)} style={({ pressed }) => [st.dateBtn, { opacity: pressed ? 0.6 : 1 }]}>
                  <Text style={st.date}>
                    {d.getMonth() + 1}월 {d.getDate()}일 {WEEKDAY[d.getDay()]} ▾
                  </Text>
                </Pressable>
                <NavBtn label="›" onPress={() => setSelected(addDays(date, 1))} />
                {date !== today() && <NavBtn label="오늘" onPress={() => setSelected(today())} />}
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={st.score}>{S.score ?? '–'}</Text>
              <Text style={st.scoreLabel}>시간 점수</Text>
            </View>
          </View>
          <View style={st.route}>
            {stops.length ? (
              stops.map((s, i) => (
                <View key={`${s.s}-${i}`} style={st.stopWrap}>
                  {i > 0 && <Text style={st.leg}>– {s.tr || '이동'} –</Text>}
                  <View style={st.dot} />
                  <Text style={st.stop}>{s.place}</Text>
                  <Text style={st.stopTime}>{fm(s.s)}</Text>
                </View>
              ))
            ) : (
              <Text style={st.stopTime}>장소가 기록되면 오늘의 동선이 여기 이어져요</Text>
            )}
          </View>
        </View>

        <View style={{ padding: 16 }} onLayout={(e) => (outerY.current = e.nativeEvent.layout.y)}>
          {!!syncNote && <Text style={[st.note, { color: c.mute }]}>{syncNote}</Text>}
          <View onLayout={(e) => (innerY.current = e.nativeEvent.layout.y)}>
            <Timeline
              day={day}
              date={date}
              plans={S.plans}
              onPress={(kind, item) => setEdit({ kind, item })}
              onAdd={(kind, s) => setEdit({ kind, isNew: true, item: { id: '', t: '', s, e: s + (kind === 'phone' ? 30 : 60), place: '', tr: '' } })}
              onZoomStep={zoomStep}
            />
          </View>
        </View>
      </ScrollView>

      <View style={[st.dock, { backgroundColor: c.bg, borderTopColor: c.line, paddingBottom: 10 }]}>
        {toast && (
          <View style={st.toast}>
            <Text style={{ flex: 1, color: toast.err ? c.ph : c.ink, fontWeight: toast.err ? '700' : '400' }}>{toast.msg}</Text>
            {toast.undo && (
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={async () => {
                  await saveDay(toast.undo!.date, toast.undo!.day);
                  show({ msg: '되돌렸어요.' });
                }}
              >
                <Text style={{ color: c.co, fontWeight: '700', textDecorationLine: 'underline' }}>되돌리기</Text>
              </Pressable>
            )}
          </View>
        )}
        <View style={st.form}>
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={submit}
            returnKeyType="send"
            placeholder="3시 운동 @헬스장 버스 · 운동 삭제"
            placeholderTextColor={c.mute}
            style={[st.input, { borderColor: c.co, color: c.ink }]}
            accessibilityLabel="일정 입력"
          />
          <Pressable accessibilityRole="button" onPress={submit} disabled={busy} style={[st.send, { backgroundColor: c.co, opacity: busy ? 0.5 : 1 }]}>
            <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 16 }}>{busy ? '…' : '입력'}</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingTop: 8 }}>
          {EXAMPLES.map((ex) => (
            <Pressable key={ex} onPress={() => setQ(ex)} style={[st.chip, { borderColor: c.line }]}>
              <Text style={{ color: c.mute, fontSize: 13 }}>{ex}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <CalendarSheet visible={calendar} selected={date} onPick={setSelected} onClose={() => setCalendar(false)} />
      <ItemSheet date={date} target={edit} check={edit ? day.checks[edit.item.id] : undefined} onClose={() => setEdit(null)} />
    </KeyboardAvoidingView>
  );
}

function routeStops(act: Item[]) {
  const sorted = [...act].filter((x) => !x.move).sort((a, b) => a.s - b.s);
  const out: { place: string; tr: string; s: number }[] = [];
  for (const x of sorted) {
    if (!x.place) continue;
    const last = out[out.length - 1];
    if (!last || last.place !== x.place) out.push({ place: x.place, tr: x.tr, s: x.s });
  }
  return out;
}

function NavBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.navBtn, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: '#fff', fontSize: label.length > 1 ? 14 : 20 }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  band: { paddingHorizontal: 16, paddingBottom: 18 },
  bandRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  h1: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  navBtn: { minWidth: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#ffffff55', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  dateBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  date: { color: '#fff', fontSize: 16, fontWeight: '600' },
  score: { color: '#fff', fontSize: 60, fontWeight: '800', lineHeight: 64, fontVariant: ['tabular-nums'] },
  scoreLabel: { color: '#ffffffcc', fontSize: 13 },
  route: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 14, rowGap: 6 },
  stopWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  leg: { color: '#ffffffcc', fontSize: 12, paddingHorizontal: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
  stop: { color: '#fff', fontWeight: '700', fontSize: 14 },
  stopTime: { color: '#ffffffbb', fontSize: 13 },
  note: { fontSize: 13, marginBottom: 8 },
  dock: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  form: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 50, borderWidth: 2, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  send: { height: 50, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
});
