import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MenuButton } from '../components/AppMenu';
import { BottomSheet } from '../components/BottomSheet';
import { DateTimeWheel } from '../components/DateTimeWheel';
import { PlanTimetable } from '../components/PlanTimetable';
import { useTheme, type Theme } from '../components/theme';
import { fromRemind, remindLabel, toRemind } from '../lib/alerts';
import { askPermission } from '../lib/notify';
import { addDays, today } from '../lib/time';
import { addTodo, clearDone, deleteTodo, dueLabel, duePresets, editTodo, saveList, sortTodos, toggleTodo, useList, type ListName, type Todo } from '../lib/todos';

const TABS: { name: ListName; label: string; hint: string; placeholder: string; empty: string }[] = [
  {
    name: 'todos',
    label: '할 일',
    hint: '기한이 가까운 것부터 보여요. 동그라미를 누르면 끝낸 일로 옮겨져요.',
    placeholder: '할 일 적기 · 예: 보고서 초안',
    empty: '할 일이 없어요. 아래 칸에 적고 추가를 누르세요.',
  },
  {
    name: 'goals',
    label: '장기 목표',
    hint: '꾸준히 해 나갈 것. 기한을 정해 두면 남은 날이 보여요.',
    placeholder: '장기 목표 적기 · 예: 영어 공부, 한 달에 책 2권',
    empty: '오래 해 나갈 목표를 적어 보세요. 예: 공부, 독서, 운동',
  },
  {
    name: 'donts',
    label: '하지 말 것',
    hint: '줄이거나 끊고 싶은 것을 적어 두고 자주 보세요.',
    placeholder: '하지 말 것 적기 · 예: 자기 전 휴대폰',
    empty: '하지 않기로 한 것을 적어 보세요. 예: 야식, 자기 전 휴대폰',
  },
];

/** 계획하기: a day's timetable of plans, to-dos with deadlines, long-term goals, and things not to do. */
export default function PlanScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ListName | 'timetable'>('timetable');
  // Today's to-do bar opens this screen on the 할 일 tab.
  const { tab: asked, at } = useLocalSearchParams<{ tab?: string; at?: string }>();
  useEffect(() => {
    if (asked === 'todos' || asked === 'goals' || asked === 'donts' || asked === 'timetable') setView(asked);
  }, [asked, at]);
  // The list tabs keep their last list while the timetable is shown.
  const tab: ListName = view === 'timetable' ? 'todos' : view;
  const setTab = setView;
  const T = TABS.find((x) => x.name === tab)!;
  const lists = { todos: useList('todos'), goals: useList('goals'), donts: useList('donts') };
  const { open, done } = sortTodos(lists[tab]);
  const withDue = tab !== 'donts';
  const now = today();

  const [q, setQ] = useState('');
  // The deadline a new item gets: today for to-dos, none for goals.
  const [newDue, setNewDue] = useState<string | undefined>(now);
  useEffect(() => setNewDue(tab === 'todos' ? today() : undefined), [tab]);
  const [dueFor, setDueFor] = useState<{ id: string | null; due?: string } | null>(null);
  const [remindFor, setRemindFor] = useState<Todo | null>(null);
  const [showDone, setShowDone] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; list: ListName; undo?: Todo[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  const show = (msg: string, undo?: Todo[]) => {
    setToast({ msg, list: tab, undo });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 6000);
  };
  const add = async () => {
    const text = q.trim();
    if (!text) return;
    setQ('');
    await addTodo(tab, text, withDue ? newDue : undefined);
  };

  const row = (t: Todo) => (
    <TodoRow
      key={t.id}
      t={t}
      c={c}
      kind={tab}
      now={now}
      editing={editing === t.id}
      onToggle={() => toggleTodo(tab, t.id)}
      onEdit={() => setEditing(t.id)}
      onRemind={() => {
        Keyboard.dismiss();
        setRemindFor(t);
      }}
      onDue={() => {
        Keyboard.dismiss();
        setDueFor({ id: t.id, due: t.due });
      }}
      onSave={async (text) => {
        setEditing(null);
        if (text.trim() && text.trim() !== t.text) await editTodo(tab, t.id, { text: text.trim() });
      }}
      onDelete={async () => show(`지웠어요: ${t.text}`, await deleteTodo(tab, t.id))}
    />
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <View style={[st.head, { paddingTop: insets.top + 8 }]}>
        <Text style={[st.h1, { color: c.ink, flex: 1 }]}>계획하기</Text>
        <MenuButton />
      </View>
      <View accessibilityRole="tablist" style={[st.seg, { backgroundColor: c.soft }]}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: view === 'timetable' }}
          onPress={() => {
            setView('timetable');
            setEditing(null);
          }}
          style={[st.segBtn, view === 'timetable' && { backgroundColor: c.bg, borderColor: c.line }]}
        >
          <Text style={{ color: view === 'timetable' ? c.ink : c.mute, fontWeight: view === 'timetable' ? '800' : '600', fontSize: 15 }}>시간표</Text>
        </Pressable>
        {TABS.map((x) => {
          const on = x.name === view;
          const n = lists[x.name].filter((t) => !t.done).length;
          return (
            <Pressable
              key={x.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                setTab(x.name);
                setEditing(null);
              }}
              style={[st.segBtn, on && { backgroundColor: c.bg, borderColor: c.line }]}
            >
              <Text style={{ color: on ? c.ink : c.mute, fontWeight: on ? '800' : '600', fontSize: 15 }}>
                {x.label}
                {n ? <Text style={{ color: on ? c.co : c.mute, fontSize: 13 }}> {n}</Text> : null}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {view === 'timetable' ? (
        <PlanTimetable bottom={10 + (keyboard ? 0 : insets.bottom)} />
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
            <Text style={[st.hint, { color: c.mute }]}>{T.hint}</Text>
            {open.length === 0 && done.length === 0 && <Text style={[st.empty, { color: c.mute }]}>{T.empty}</Text>}
            {open.length === 0 && done.length > 0 && <Text style={[st.empty, { color: c.mute }]}>모두 끝냈어요.</Text>}
            {open.map(row)}

            {done.length > 0 && (
              <View style={[st.doneHead, { borderTopColor: c.line }]}>
                <Pressable accessibilityRole="button" onPress={() => setShowDone(!showDone)} style={st.doneToggle}>
                  <Text style={{ color: c.ink, fontWeight: '700', fontSize: 15 }}>
                    {tab === 'goals' ? '이룬 목표' : '완료'} {done.length}개 {showDone ? '▴' : '▾'}
                  </Text>
                </Pressable>
                <View style={{ flex: 1 }} />
                <Pressable accessibilityRole="button" onPress={async () => show(`완료한 ${done.length}개를 지웠어요.`, await clearDone(tab))} style={st.doneToggle}>
                  <Text style={{ color: c.ph, fontWeight: '700', fontSize: 14 }}>완료 지우기</Text>
                </Pressable>
              </View>
            )}
            {showDone && done.map(row)}
          </ScrollView>

          {/* No tab bar below: keep the input clear of the phone's navigation bar. */}
          <View style={[st.dock, { borderTopColor: c.line, backgroundColor: c.bg, paddingBottom: 10 + (keyboard ? 0 : insets.bottom) }]}>
            {toast && (
              <View style={st.toast}>
                <Text style={{ flex: 1, color: c.ink }}>{toast.msg}</Text>
                {toast.undo && (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={async () => {
                      await saveList(toast.list, toast.undo!);
                      show('되돌렸어요.');
                    }}
                  >
                    <Text style={{ color: c.co, fontWeight: '700', textDecorationLine: 'underline' }}>되돌리기</Text>
                  </Pressable>
                )}
              </View>
            )}
            {withDue && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`새 항목 기한: ${newDue ? dueLabel(newDue, now).text : '없음'}. 눌러서 바꾸기`}
                onPress={() => {
                  Keyboard.dismiss();
                  setDueFor({ id: null, due: newDue });
                }}
                style={({ pressed }) => [st.newDue, { borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={{ color: newDue ? c.co : c.mute, fontSize: 13, fontWeight: '700' }}>⏱ 기한: {newDue ? dueLabel(newDue, now).text : '없음'} ▾</Text>
              </Pressable>
            )}
            <View style={st.form}>
              <TextInput
                value={q}
                onChangeText={setQ}
                onSubmitEditing={add}
                submitBehavior="submit"
                returnKeyType="done"
                placeholder={T.placeholder}
                placeholderTextColor={c.mute}
                accessibilityLabel={`${T.label} 입력`}
                style={[st.input, { borderColor: c.co, color: c.ink }]}
              />
              <Pressable accessibilityRole="button" onPress={add} style={({ pressed }) => [st.send, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}>
                <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 16 }}>추가</Text>
              </Pressable>
            </View>
          </View>
        </>
      )}

      {dueFor && (
        <DueSheet
          initial={dueFor.due}
          onClose={() => setDueFor(null)}
          onPick={async (due) => {
            const id = dueFor.id;
            setDueFor(null);
            if (id) await editTodo(tab, id, { due });
            else setNewDue(due);
          }}
        />
      )}
      {remindFor && (
        <RemindSheet
          todo={remindFor}
          onClose={() => setRemindFor(null)}
          onPick={async (remind) => {
            const id = remindFor.id;
            setRemindFor(null);
            await editTodo('todos', id, { remind });
            if (remind) askPermission().catch(() => {});
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

/** When to be reminded of a to-do: a quick choice, or any day and time on the wheel; or none. */
function RemindSheet({ todo, onPick, onClose }: { todo: Todo; onPick: (remind: string | undefined) => void; onClose: () => void }) {
  const c = useTheme();
  const now = today();
  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  // The next full hour, unless the to-do already has a time.
  const first = todo.remind ? fromRemind(todo.remind) : nowMin < 23 * 60 ? { date: now, min: (Math.floor(nowMin / 60) + 1) * 60 } : { date: addDays(now, 1), min: 9 * 60 };
  const [at, setAt] = useState(first);
  const [err, setErr] = useState('');
  const inHour = Math.ceil((nowMin + 60) / 5) * 5;
  const presets = [
    inHour < 1440 ? { label: '1시간 뒤', date: now, min: inHour } : null,
    nowMin < 21 * 60 ? { label: '오늘 저녁 9시', date: now, min: 21 * 60 } : null,
    { label: '내일 아침 9시', date: addDays(now, 1), min: 9 * 60 },
    todo.due && todo.due > addDays(now, 1) ? { label: '기한 날 아침 9시', date: todo.due, min: 9 * 60 } : null,
  ].filter((p) => !!p);
  const value = toRemind(at.date, at.min);
  return (
    <BottomSheet onClose={onClose}>
      <Text style={[st.sheetH, { color: c.ink }]}>언제 알려 줄까요?</Text>
      <Text numberOfLines={1} style={{ color: c.mute, fontSize: 14, marginTop: -4, marginBottom: 10 }}>
        {todo.text}
      </Text>
      <View style={st.presets}>
        {presets.map((p) => {
          const on = toRemind(p.date, p.min) === value;
          return (
            <Pressable
              key={p.label}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                setAt({ date: p.date, min: p.min });
                setErr('');
              }}
              style={[st.preset, { borderColor: on ? c.co : c.line, backgroundColor: on ? c.coTint : 'transparent' }]}
            >
              <Text style={{ color: on ? c.co : c.ink, fontWeight: '700', fontSize: 14 }}>{p.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: c.co, fontSize: 16, fontWeight: '800', marginTop: 12 }}>⏰ {remindLabel(value, now)}</Text>
      <DateTimeWheel
        date={at.date}
        min={at.min}
        onChange={(date, min) => {
          setAt({ date, min });
          setErr('');
        }}
      />
      {!!err && <Text style={{ color: c.ph, marginTop: 6 }}>{err}</Text>}
      <View style={st.sheetActs}>
        <Pressable accessibilityRole="button" onPress={() => onPick(undefined)} style={({ pressed }) => [st.btn, { backgroundColor: c.soft, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={{ color: c.ink, fontWeight: '700', fontSize: 15 }}>알림 없음</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            const when = new Date(`${at.date}T00:00`);
            when.setMinutes(at.min);
            if (when.getTime() <= Date.now()) return setErr('이미 지난 시간이에요. 앞으로의 시간을 골라 주세요.');
            onPick(value);
          }}
          style={({ pressed }) => [st.btn, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 15 }}>확인</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

/** Pick a deadline: a quick choice, or any date on the wheel; or none. */
function DueSheet({ initial, onPick, onClose }: { initial?: string; onPick: (due: string | undefined) => void; onClose: () => void }) {
  const c = useTheme();
  const now = today();
  const [date, setDate] = useState(initial ?? now);
  return (
    <BottomSheet onClose={onClose}>
      <Text style={[st.sheetH, { color: c.ink }]}>언제까지 할까요?</Text>
      <View style={st.presets}>
        {duePresets(now).map((p) => {
          const on = p.date === date;
          return (
            <Pressable
              key={p.label}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setDate(p.date)}
              style={[st.preset, { borderColor: on ? c.co : c.line, backgroundColor: on ? c.coTint : 'transparent' }]}
            >
              <Text style={{ color: on ? c.co : c.ink, fontWeight: '700', fontSize: 14 }}>{p.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: c.co, fontSize: 16, fontWeight: '800', marginTop: 12 }}>{dueLabel(date, now).text}</Text>
      <DateTimeWheel dateOnly date={date} min={0} onChange={(d) => setDate(d)} />
      <View style={st.sheetActs}>
        <Pressable accessibilityRole="button" onPress={() => onPick(undefined)} style={({ pressed }) => [st.btn, { backgroundColor: c.soft, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={{ color: c.ink, fontWeight: '700', fontSize: 15 }}>기한 없음</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" onPress={() => onPick(date)} style={({ pressed }) => [st.btn, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 15 }}>확인</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

function TodoRow({
  t,
  c,
  kind,
  now,
  editing,
  onToggle,
  onEdit,
  onDue,
  onRemind,
  onSave,
  onDelete,
}: {
  t: Todo;
  c: Theme;
  kind: ListName;
  now: string;
  editing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDue: () => void;
  onRemind: () => void;
  onSave: (text: string) => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(t.text);
  useEffect(() => setText(t.text), [t.text, editing]);
  const due = t.due ? dueLabel(t.due, now) : null;
  const dueColor = !due || t.done ? c.mute : due.tone === 'late' ? c.ph : due.tone === 'soon' ? c.co : c.mute;
  return (
    <View style={[st.row, { borderBottomColor: c.line }]}>
      {kind === 'donts' ? (
        <View style={st.check}>
          <View style={[st.circle, { borderColor: c.ph }]}>
            <View style={[st.slash, { backgroundColor: c.ph }]} />
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: t.done }} accessibilityLabel={t.text} onPress={onToggle} style={st.check}>
          <View style={[st.circle, { borderColor: t.done ? c.co : c.mute, backgroundColor: t.done ? c.co : 'transparent' }]}>
            {t.done && <Text style={{ color: c.coInk, fontSize: 13, fontWeight: '900' }}>✓</Text>}
          </View>
        </Pressable>
      )}
      <View style={{ flex: 1, paddingVertical: 4 }}>
        {editing ? (
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => onSave(text)}
            onBlur={() => onSave(text)}
            returnKeyType="done"
            style={[st.text, st.editing, { color: c.ink, borderColor: c.co }]}
          />
        ) : (
          <Pressable accessibilityRole="button" accessibilityHint="눌러서 고치기" onPress={onEdit} style={{ minHeight: 36, justifyContent: 'center' }}>
            <Text style={[st.text, { color: t.done ? c.mute : c.ink, textDecorationLine: t.done ? 'line-through' : 'none' }]}>{t.text}</Text>
          </Pressable>
        )}
        {kind !== 'donts' && (
          <View style={st.chipRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={`기한: ${due ? due.text : '없음'}. 눌러서 바꾸기`} onPress={onDue} hitSlop={6} style={st.dueChip}>
              <Text style={{ color: dueColor, fontSize: 13, fontWeight: due ? '700' : '500' }}>{due ? `⏱ ${due.text}` : '+ 기한 정하기'}</Text>
            </Pressable>
            {kind === 'todos' && !t.done && (
              <Pressable accessibilityRole="button" accessibilityLabel={`리마인드: ${t.remind ? remindLabel(t.remind, now) : '없음'}. 눌러서 바꾸기`} onPress={onRemind} hitSlop={6} style={st.dueChip}>
                <Text style={{ color: t.remind && t.remind > `${now}T${pad2(new Date())}` ? c.co : c.mute, fontSize: 13, fontWeight: t.remind ? '700' : '500' }}>
                  {t.remind ? `⏰ ${remindLabel(t.remind, now)}` : '⏰ 알림'}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${t.text} 지우기`} onPress={onDelete} hitSlop={4} style={st.del}>
        <Text style={{ color: c.mute, fontSize: 18 }}>✕</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 },
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3, marginHorizontal: 16 },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  hint: { fontSize: 13, marginTop: 12, marginBottom: 4 },
  empty: { fontSize: 15, textAlign: 'center', marginTop: 40 },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 56 },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  slash: { width: 26, height: 2, transform: [{ rotate: '-45deg' }] },
  text: { fontSize: 16, lineHeight: 22, paddingVertical: 4 },
  editing: { borderBottomWidth: 2, paddingHorizontal: 2 },
  dueChip: { alignSelf: 'flex-start', paddingBottom: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  del: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  doneHead: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 16 },
  doneToggle: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  dock: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  newDue: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center', marginBottom: 8 },
  form: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 50, borderWidth: 2, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  send: { height: 50, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sheetH: { fontSize: 20, fontWeight: '800', marginBottom: 10 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { borderWidth: 1.5, borderRadius: 18, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  sheetActs: { flexDirection: 'row', marginTop: 14, alignItems: 'center' },
  btn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});

/** "HH:MM" now, to tell a reminder still ahead (blue) from one gone by (grey). */
const pad2 = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
