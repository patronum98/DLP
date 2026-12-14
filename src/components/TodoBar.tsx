import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { remindLabel } from '../lib/alerts';
import { today } from '../lib/time';
import { addTodo, dueLabel, sortTodos, toggleTodo, useList, type Todo } from '../lib/todos';
import { BottomSheet } from './BottomSheet';
import { useTheme } from './theme';

/** Dots drawn in the bar before the rest is counted as "+n". */
const MAX_DOTS = 14;

/**
 * The small bar at the bottom of Today: one dot per open to-do. Push it up (or tap it) for the
 * to-do list; ticking one off there takes its dot away.
 */
export function TodoBar() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { open } = sortTodos(useList('todos'));
  const [shown, setShown] = useState(false);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => g.dy < -20 && setShown(true),
    }),
  ).current;
  const dots = Math.min(open.length, MAX_DOTS);

  return (
    <>
      <View {...pan.panHandlers} style={[st.bar, { backgroundColor: c.bg, borderTopColor: c.line, paddingBottom: 6 + insets.bottom }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open.length ? `할 일 ${open.length}개. 위로 올리거나 눌러서 보기` : '할 일 없음. 위로 올리거나 눌러서 보기'}
          onPress={() => setShown(true)}
          style={st.hit}
        >
          <View style={[st.handle, { backgroundColor: c.line }]} />
          <View style={st.dots}>
            {open.length === 0 ? (
              <Text style={{ color: c.mute, fontSize: 12 }}>할 일 없음</Text>
            ) : (
              <>
                {Array.from({ length: dots }, (_, i) => (
                  <View key={i} style={[st.dot, { backgroundColor: c.co }]} />
                ))}
                {open.length > dots && <Text style={{ color: c.co, fontSize: 12, fontWeight: '700' }}>+{open.length - dots}</Text>}
              </>
            )}
          </View>
        </Pressable>
      </View>
      {shown && <TodoSheet open={open} onClose={() => setShown(false)} />}
    </>
  );
}

function TodoSheet({ open, onClose }: { open: Todo[]; onClose: () => void }) {
  const c = useTheme();
  const now = today();
  const [q, setQ] = useState('');
  const add = async () => {
    const text = q.trim();
    if (!text) return;
    setQ('');
    await addTodo('todos', text, now);
  };
  return (
    <BottomSheet onClose={onClose}>
      <View style={st.head}>
        <Text style={{ color: c.ink, fontSize: 20, fontWeight: '800', flex: 1 }}>할 일 {open.length ? <Text style={{ color: c.co }}>{open.length}</Text> : null}</Text>
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          onPress={() => {
            onClose();
            router.navigate(`/plan?tab=todos&at=${Date.now()}` as Href);
          }}
        >
          <Text style={{ color: c.co, fontWeight: '700', fontSize: 14 }}>계획하기에서 보기 ›</Text>
        </Pressable>
      </View>
      <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
        {open.length === 0 && <Text style={{ color: c.mute, fontSize: 15, textAlign: 'center', marginVertical: 24 }}>남은 할 일이 없어요.</Text>}
        {open.map((t) => {
          const due = t.due ? dueLabel(t.due, now) : null;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: false }}
              accessibilityLabel={t.text}
              onPress={() => toggleTodo('todos', t.id)}
              style={[st.row, { borderBottomColor: c.line }]}
            >
              <View style={[st.circle, { borderColor: c.mute }]} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.ink, fontSize: 16 }}>{t.text}</Text>
                {(due || t.remind) && (
                  <Text style={{ fontSize: 12, fontWeight: '700', marginTop: 2 }}>
                    {due && <Text style={{ color: due.tone === 'late' ? c.ph : due.tone === 'soon' ? c.co : c.mute }}>⏱ {due.text}</Text>}
                    {due && t.remind ? '   ' : ''}
                    {t.remind && <Text style={{ color: c.mute }}>⏰ {remindLabel(t.remind, now)}</Text>}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={st.form}>
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={add}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder="오늘 할 일 추가"
          placeholderTextColor={c.mute}
          accessibilityLabel="할 일 입력"
          style={[st.input, { borderColor: c.line, color: c.ink }]}
        />
        <Pressable accessibilityRole="button" onPress={add} style={({ pressed }) => [st.send, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 15 }}>추가</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const st = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth },
  hit: { alignItems: 'center', paddingTop: 6, minHeight: 36 },
  handle: { width: 36, height: 4, borderRadius: 2, marginBottom: 7 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 14, paddingBottom: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  form: { flexDirection: 'row', gap: 8, marginTop: 12 },
  input: { flex: 1, height: 46, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  send: { height: 46, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
