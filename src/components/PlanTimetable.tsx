import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';

import { clearPastPlans, countPastPlans, run } from '../lib/commands';
import { pastPlans } from '../lib/past';
import { stats } from '../lib/stats';
import { useDay } from '../lib/store';
import { addDays, fromYmd, nowMin, today, WEEKDAY } from '../lib/time';
import type { Item, Kind } from '../lib/types';
import { BottomSheet } from './BottomSheet';
import { CalendarSheet } from './CalendarSheet';
import { ToastLine, useDayEdits } from './DayToast';
import { ItemSheet } from './ItemSheet';
import { Timeline } from './Timeline';
import { useTheme } from './theme';

/**
 * 계획하기's 시간표: one day's plans only. Nothing about what actually happened is written here;
 * the plans made here are what the Today screen shows in its 계획 column.
 */
export function PlanTimetable({ bottom }: { bottom: number }) {
  const c = useTheme();
  const [date, setDate] = useState(today());
  const [day] = useDay(date);
  const [edit, setEdit] = useState<{ kind: Kind; item: Item; isNew?: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pick, setPick] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [q, setQ] = useState('');
  const { toast, show, remove, move } = useDayEdits(date, day);
  const scroll = useRef<ScrollViewInstance>(null);
  const viewH = useRef(0);
  const tlY = useRef(0);

  const d = fromYmd(date);
  const label = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY[d.getDay()]})`;
  const isToday = date === today();

  const newAt = () => {
    // The next full hour today, 9시 on other days.
    const n = nowMin(date);
    const s = n >= 0 && n < 23 * 60 ? Math.ceil((n + 1) / 60) * 60 : 9 * 60;
    setEdit({ kind: 'plan', isNew: true, item: { id: '', t: '', s, e: s + 60, place: '', tr: '' } });
  };

  const submit = async () => {
    const text = q.trim();
    if (!text) return;
    setQ('');
    try {
      const r = await run(text, date, 'plan');
      if (!r.ok) setQ(text);
      if (r.date !== date) setDate(r.date);
      show({ msg: r.msg, err: !r.ok, undo: r.undo && { date: r.date, day: r.undo } });
    } catch {
      setQ(text);
      show({ msg: '알아듣지 못했어요. 예: 3시 운동, 내일 9시 회의', err: true });
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={st.nav}>
        <Pressable accessibilityRole="button" accessibilityLabel="전날" onPress={() => setDate(addDays(date, -1))} style={st.arrow}>
          <Text style={{ color: c.ink, fontSize: 22 }}>‹</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityHint="눌러서 날짜 고르기" onPress={() => setPick(true)} style={st.dateBtn}>
          <Text style={{ color: c.ink, fontSize: 17, fontWeight: '800' }}>
            {label} ▾{isToday ? <Text style={{ color: c.co, fontSize: 14 }}> 오늘</Text> : null}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="다음날" onPress={() => setDate(addDays(date, 1))} style={st.arrow}>
          <Text style={{ color: c.ink, fontSize: 22 }}>›</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {!isToday && (
          <Pressable accessibilityRole="button" onPress={() => setDate(today())} style={[st.todayBtn, { borderColor: c.line }]}>
            <Text style={{ color: c.ink, fontWeight: '700', fontSize: 13 }}>오늘</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="지난 일정 지우기" onPress={() => setClearing(true)} style={[st.todayBtn, { borderColor: c.line }]}>
          <Text style={{ color: c.ph, fontWeight: '700', fontSize: 13 }}>지난 일정 삭제</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scroll}
        scrollEnabled={!dragging}
        contentContainerStyle={{ paddingLeft: 2, paddingRight: 10, paddingBottom: 24 }}
        onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
      >
        <View onLayout={(e) => (tlY.current = e.nativeEvent.layout.y)}>
          <Timeline
            day={day}
            date={date}
            plans={stats(day, date).plans}
            columns={['plan']}
            addKinds={['plan']}
            onPress={(kind, item) => setEdit({ kind, item })}
            onAdd={(_, s) => setEdit({ kind: 'plan', isNew: true, item: { id: '', t: '', s, e: s + 60, place: '', tr: '' } })}
            onDelete={remove}
            onMove={move}
            onDragging={setDragging}
            onAutoScroll={(y, center) => setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, tlY.current + y - (center ? viewH.current / 2 : 8)), animated: false }), 0)}
          />
        </View>
      </ScrollView>

      {/* No tab bar below: keep the input clear of the phone's navigation bar. */}
      <View style={[st.dock, { borderTopColor: c.line, backgroundColor: c.bg, paddingBottom: bottom }]}>
        <ToastLine toast={toast} onShow={show} />
        <View style={st.form}>
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="done"
            placeholder="예: 3시 운동 · 내일 9시 회의"
            placeholderTextColor={c.mute}
            accessibilityLabel="계획 입력"
            style={[st.input, { borderColor: c.co, color: c.ink }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={q.trim() ? '계획 추가' : '시간 골라 계획 추가'}
            onPress={() => {
              if (q.trim()) return submit();
              Keyboard.dismiss();
              newAt();
            }}
            style={({ pressed }) => [st.send, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 16 }}>{q.trim() ? '추가' : '+ 일정'}</Text>
          </Pressable>
        </View>
      </View>

      <CalendarSheet
        visible={pick}
        selected={date}
        onPick={(x) => {
          setPick(false);
          setDate(x);
        }}
        onClose={() => setPick(false)}
      />
      {clearing && (
        <PastSheet
          date={date}
          label={label}
          dayCount={pastPlans(day.plan, date, today(), nowMin(today())).length}
          onClose={() => setClearing(false)}
          onDone={(r) => {
            setClearing(false);
            show(r.count ? { msg: `지난 일정 ${r.count}개를 지웠어요.`, undo: r.undo } : { msg: '지울 지난 일정이 없어요.' });
          }}
        />
      )}
      <ItemSheet date={date} target={edit} kinds={['plan']} planning onClose={() => setEdit(null)} onDelete={remove} />
    </View>
  );
}

/** Choose what to clear: this day's finished plans, or every finished plan up to now. */
function PastSheet({
  date,
  label,
  dayCount,
  onClose,
  onDone,
}: {
  date: string;
  label: string;
  dayCount: number;
  onClose: () => void;
  onDone: (r: Awaited<ReturnType<typeof clearPastPlans>>) => void;
}) {
  const c = useTheme();
  const [all, setAll] = useState<number | null>(null);
  useEffect(() => {
    countPastPlans(today(), nowMin(today())).then(setAll, () => setAll(0));
  }, []);
  const go = async (which: string[] | 'all') => onDone(await clearPastPlans(which, today(), nowMin(today())));
  const Option = ({ text, n, onPress }: { text: string; n: number | null; onPress: () => void }) => (
    <Pressable accessibilityRole="button" disabled={!n} onPress={onPress} style={({ pressed }) => [st.option, { borderColor: c.line, opacity: !n ? 0.45 : pressed ? 0.7 : 1 }]}>
      <Text style={{ color: c.ink, fontSize: 16, fontWeight: '700', flex: 1 }}>{text}</Text>
      <Text style={{ color: n ? c.ph : c.mute, fontSize: 15, fontWeight: '800' }}>{n == null ? '…' : `${n}개`}</Text>
    </Pressable>
  );
  return (
    <BottomSheet onClose={onClose}>
      <Text style={{ color: c.ink, fontSize: 20, fontWeight: '800' }}>지난 일정 지우기</Text>
      <Text style={{ color: c.mute, fontSize: 13, marginTop: 6, marginBottom: 12 }}>
        이미 끝난 계획을 지워요. 앞으로의 일정은 그대로예요. 지운 계획은 피드백에서도 빠지고, 지운 직후에는 되돌릴 수 있어요.
      </Text>
      <Option text={`${label}의 지난 일정`} n={dayCount} onPress={() => go([date])} />
      <Option text="지금까지의 모든 지난 일정" n={all} onPress={() => go('all')} />
      <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [st.cancel, { backgroundColor: c.soft, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={{ color: c.ink, fontWeight: '700', fontSize: 15 }}>취소</Text>
      </Pressable>
    </BottomSheet>
  );
}

const st = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, minHeight: 54, marginBottom: 8 },
  cancel: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8 },
  arrow: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  dateBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, flexShrink: 1 },
  todayBtn: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center', marginRight: 8 },
  dock: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10 },
  form: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 50, borderWidth: 2, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  send: { height: 50, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
