import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';

import { ToastLine, useDayEdits } from '../components/DayToast';
import { ItemSheet } from '../components/ItemSheet';
import { Timeline } from '../components/Timeline';
import { TodoBar } from '../components/TodoBar';
import { Welcome } from '../components/Welcome';
import { WeekStrip, type CalMode } from '../components/WeekStrip';
import { useTheme } from '../components/theme';
import { setSelected, useSelected } from '../lib/selected';
import { stats } from '../lib/stats';
import { useDay } from '../lib/store';
import { syncDay } from '../lib/sync';
import type { Item, Kind } from '../lib/types';

/** Height of the timeline's column titles above the hours. */
const TIMELINE_HEAD = 70;

/**
 * Today: the day's plans (made in 계획하기) beside what actually happened.
 * Plans are not added here; empty space in the 실제 column records what was done.
 */
export default function Today() {
  const c = useTheme();
  const date = useSelected();
  const [day] = useDay(date);
  const [edit, setEdit] = useState<{ kind: Kind; item: Item; isNew?: boolean } | null>(null);
  // While an item is dragged on the timeline the page must not scroll under the finger.
  const [dragging, setDragging] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const { toast, show, remove, move } = useDayEdits(date, day);
  const scroll = useRef<ScrollViewInstance>(null);
  const viewH = useRef(0);
  const [viewHeight, setViewHeight] = useState(0);
  // Just the date at first; pull down for the week, again for the month.
  const [calMode, setCalMode] = useState<CalMode>('day');
  const outerY = useRef(0);
  const innerY = useRef(0);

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

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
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
      {/* The full-screen calendar takes the whole screen. */}
      {calMode !== 'full' && (
        <ScrollView
          ref={scroll}
          scrollEnabled={!dragging}
          contentContainerStyle={{ paddingBottom: 24 }}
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
                addKinds={['act']}
                onPress={(kind, item) => setEdit({ kind, item })}
                onAdd={(kind, s) => setEdit({ kind, isNew: true, item: { id: '', t: '', s, e: s + 60, place: '', tr: '' } })}
                onDelete={remove}
                onMove={move}
                onDragging={(on) => setDragging(on)}
                onAutoScroll={(y, center) =>
                  // Today opens with the orange now-line in the middle of the screen; other days near the morning.
                  setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, outerY.current + innerY.current + y - (center ? viewH.current / 2 : 8)), animated: false }), 0)
                }
                fitHeight={calMode === 'month' && viewHeight ? Math.max(120, viewHeight - 32 - TIMELINE_HEAD) : undefined}
              />
            </View>
          </View>
        </ScrollView>
      )}
      {toast && (
        <View style={[st.toastBar, { backgroundColor: c.bg, borderTopColor: c.line }]}>
          <ToastLine toast={toast} onShow={show} />
        </View>
      )}
      {/* To-dos as dots; it keeps itself above the phone's navigation bar. */}
      {calMode !== 'full' && <TodoBar />}
      {/* First launch: basic mode, with the extras that need a permission offered one by one. */}
      <Welcome />
      <ItemSheet date={date} target={edit} kinds={['act']} check={edit ? day.checks[edit.item.id] : undefined} onClose={() => setEdit(null)} onDelete={remove} />
    </View>
  );
}

const st = StyleSheet.create({
  note: { fontSize: 13, marginBottom: 8, paddingHorizontal: 12 },
  toastBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 8 },
});
