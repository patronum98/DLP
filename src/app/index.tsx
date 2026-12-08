import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
// Gesture-handler's ScrollView lets a pinch on the timeline take over from scrolling.
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ItemSheet } from '../components/ItemSheet';
import { Timeline } from '../components/Timeline';
import { WeekStrip, type CalMode } from '../components/WeekStrip';
import { useTheme } from '../components/theme';
import { deleteItems, editItem, run } from '../lib/commands';
import { setSelected, useSelected } from '../lib/selected';
import { stats } from '../lib/stats';
import { saveDay, useDay } from '../lib/store';
import { syncDay } from '../lib/sync';
import { fm } from '../lib/time';
import type { Day, Item, Kind } from '../lib/types';

/** Height of the timeline's column titles and zoom bar above the hours. */
const TIMELINE_HEAD = 90;

const EXAMPLES = ['3시 운동 @헬스장 버스', '오전 10시-12시 회의 @회사', '실제 2시-4시 공부 @도서관', '운동 완료', '독서 못함', '운동 5시로 변경', '3시 운동 삭제', '내일 9시 병원', '메모 우유 사기'];

export default function Today() {
  const c = useTheme();
  const date = useSelected();
  const [day] = useDay(date);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean; undo?: { date: string; day: Day } } | null>(null);
  const [edit, setEdit] = useState<{ kind: Kind; item: Item; isNew?: boolean } | null>(null);
  // While an item is dragged on the timeline the page must not scroll under the finger.
  const [dragging, setDragging] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Scroll bookkeeping so zooming the timeline keeps the same moment on screen.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const viewH = useRef(0);
  const [viewHeight, setViewHeight] = useState(0);
  // How much calendar is open at the top; with the month open the day is squeezed into the space left.
  const [calMode, setCalMode] = useState<CalMode>('week');
  // The bottom tab bar is gone, so the input bar keeps clear of the phone's navigation bar itself.
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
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

  // Every delete from the timeline or a sheet goes through here, so it can be undone from the toast.
  const remove = async (kind: Kind, items: Item[]) => {
    if (!items.length) return;
    const before = structuredClone(day);
    await deleteItems(
      date,
      kind,
      items.map((x) => x.id),
    );
    show({ msg: items.length === 1 ? `지웠어요: ${items[0].t}` : `${items.length}개를 지웠어요.`, undo: { date, day: before } });
  };

  const move = async (kind: Kind, x: Item, s: number, e: number) => {
    const before = structuredClone(day);
    await editItem(date, kind, x.id, { s, e });
    show({ msg: `옮겼어요: ${x.t} ${fm(s)}–${fm(e)}`, undo: { date, day: before } });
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

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <WeekStrip
        selected={date}
        onPick={setSelected}
        mode={calMode}
        onModeChange={(m) => {
          setCalMode(m);
          // Bring the squeezed day into view.
          if (m === 'month') requestAnimationFrame(() => scroll.current?.scrollTo({ y: outerY.current, animated: true }));
        }}
      />
      {/* The full-screen calendar takes the whole screen: no day, no input bar. */}
      {calMode !== 'full' && (
        <>
          <ScrollView
            ref={scroll}
            scrollEnabled={!dragging}
            contentContainerStyle={{ paddingBottom: 24 }}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
            onLayout={(e) => {
              viewH.current = e.nativeEvent.layout.height;
              setViewHeight(e.nativeEvent.layout.height);
            }}
          >
            <View style={{ paddingVertical: 12, paddingLeft: 2, paddingRight: 10 }} onLayout={(e) => (outerY.current = e.nativeEvent.layout.y)}>
              {!!syncNote && <Text style={[st.note, { color: c.mute }]}>{syncNote}</Text>}
              <View onLayout={(e) => (innerY.current = e.nativeEvent.layout.y)}>
                <Timeline
                  day={day}
                  date={date}
                  plans={S.plans}
                  onPress={(kind, item) => setEdit({ kind, item })}
                  onDelete={remove}
                  onMove={move}
                  onDragging={(on) => setDragging(on)}
                  onAdd={(kind, s) => setEdit({ kind, isNew: true, item: { id: '', t: '', s, e: s + 60, place: '', tr: '' } })}
                  onZoomStep={zoomStep}
                  onAutoScroll={(y) => setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, outerY.current + innerY.current + y - 8), animated: false }), 0)}
                  fitHeight={calMode === 'month' && viewHeight ? Math.max(120, viewHeight - 32 - TIMELINE_HEAD) : undefined}
                />
              </View>
            </View>
          </ScrollView>

          <View style={[st.dock, { backgroundColor: c.bg, borderTopColor: c.line, paddingBottom: 10 + (keyboard ? 0 : insets.bottom) }]}>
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
        </>
      )}
      <ItemSheet date={date} target={edit} check={edit ? day.checks[edit.item.id] : undefined} onClose={() => setEdit(null)} onDelete={remove} />
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  note: { fontSize: 13, marginBottom: 8, paddingHorizontal: 12 },
  dock: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  form: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 50, borderWidth: 2, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  send: { height: 50, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
});
