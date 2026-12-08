import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MenuButton } from '../components/AppMenu';
import { useTheme, type Theme } from '../components/theme';
import { addTodo, clearDone, deleteTodo, editTodo, saveTodos, sortTodos, toggleTodo, useTodos, type Todo } from '../lib/todos';

/** A plain to-do list, kept apart from the days: add at the bottom, tap the circle to finish. */
export default function TodoScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const list = useTodos();
  const { open, done } = sortTodos(list);
  const [q, setQ] = useState('');
  const [showDone, setShowDone] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: Todo[] } | null>(null);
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
    setToast({ msg, undo });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 6000);
  };
  const add = async () => {
    const text = q.trim();
    if (!text) return;
    setQ('');
    await addTodo(text);
  };

  const row = (t: Todo) => (
    <TodoRow
      key={t.id}
      t={t}
      c={c}
      editing={editing === t.id}
      onToggle={() => toggleTodo(t.id)}
      onEdit={() => setEditing(t.id)}
      onSave={async (text) => {
        setEditing(null);
        if (text.trim() && text.trim() !== t.text) await editTodo(t.id, text.trim());
      }}
      onDelete={async () => show(`지웠어요: ${t.text}`, await deleteTodo(t.id))}
    />
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <View style={[st.head, { paddingTop: insets.top + 8 }]}>
        <Text style={[st.h1, { color: c.ink }]}>할 일</Text>
        <Text style={{ color: c.mute, fontSize: 15, flex: 1, marginLeft: 8 }}>{open.length ? `${open.length}개 남음` : ''}</Text>
        <MenuButton />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {open.length === 0 && done.length === 0 && <Text style={[st.empty, { color: c.mute }]}>할 일이 없어요. 아래 칸에 적고 추가를 누르세요.</Text>}
        {open.length === 0 && done.length > 0 && <Text style={[st.empty, { color: c.mute }]}>모두 끝냈어요.</Text>}
        {open.map(row)}

        {done.length > 0 && (
          <View style={[st.doneHead, { borderTopColor: c.line }]}>
            <Pressable accessibilityRole="button" onPress={() => setShowDone(!showDone)} style={st.doneToggle}>
              <Text style={{ color: c.ink, fontWeight: '700', fontSize: 15 }}>
                완료 {done.length}개 {showDone ? '▴' : '▾'}
              </Text>
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable accessibilityRole="button" onPress={async () => show(`완료한 ${done.length}개를 지웠어요.`, await clearDone())} style={st.doneToggle}>
              <Text style={{ color: c.ph, fontWeight: '700', fontSize: 14 }}>완료 지우기</Text>
            </Pressable>
          </View>
        )}
        {showDone && done.map(row)}
      </ScrollView>

      {/* No tab bar below any more: keep the input clear of the phone's navigation bar. */}
      <View style={[st.dock, { borderTopColor: c.line, backgroundColor: c.bg, paddingBottom: 10 + (keyboard ? 0 : insets.bottom) }]}>
        {toast && (
          <View style={st.toast}>
            <Text style={{ flex: 1, color: c.ink }}>{toast.msg}</Text>
            {toast.undo && (
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={async () => {
                  await saveTodos(toast.undo!);
                  show('되돌렸어요.');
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
            onSubmitEditing={add}
            submitBehavior="submit"
            returnKeyType="done"
            placeholder="할 일 적기 · 예: 우유 사기"
            placeholderTextColor={c.mute}
            accessibilityLabel="할 일 입력"
            style={[st.input, { borderColor: c.co, color: c.ink }]}
          />
          <Pressable accessibilityRole="button" onPress={add} style={({ pressed }) => [st.send, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 16 }}>추가</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function TodoRow({
  t,
  c,
  editing,
  onToggle,
  onEdit,
  onSave,
  onDelete,
}: {
  t: Todo;
  c: Theme;
  editing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onSave: (text: string) => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(t.text);
  useEffect(() => setText(t.text), [t.text, editing]);
  return (
    <View style={[st.row, { borderBottomColor: c.line }]}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: t.done }} accessibilityLabel={t.text} onPress={onToggle} style={st.check}>
        <View style={[st.circle, { borderColor: t.done ? c.co : c.mute, backgroundColor: t.done ? c.co : 'transparent' }]}>
          {t.done && <Text style={{ color: c.coInk, fontSize: 13, fontWeight: '900' }}>✓</Text>}
        </View>
      </Pressable>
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
        <Pressable accessibilityRole="button" accessibilityHint="눌러서 고치기" onPress={onEdit} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
          <Text style={[st.text, { color: t.done ? c.mute : c.ink, textDecorationLine: t.done ? 'line-through' : 'none' }]}>{t.text}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`${t.text} 지우기`} onPress={onDelete} hitSlop={4} style={st.del}>
        <Text style={{ color: c.mute, fontSize: 18 }}>✕</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6 },
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  empty: { fontSize: 15, textAlign: 'center', marginTop: 40 },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 52 },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 16, lineHeight: 22, paddingVertical: 8 },
  editing: { flex: 1, borderBottomWidth: 2, paddingHorizontal: 2 },
  del: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  doneHead: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 16 },
  doneToggle: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  dock: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  form: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 50, borderWidth: 2, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  send: { height: 50, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
