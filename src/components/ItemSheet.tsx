import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { deleteItem, editItem } from '../lib/commands';
import { updateDay } from '../lib/store';
import { fm, hm } from '../lib/time';
import { NAME, type Check, type Item, type Kind } from '../lib/types';
import { useTheme } from './theme';

const CHECK_ORDER: (Check | '')[] = ['', 'done', 'part', 'miss'];
const CHECK_LABEL: Record<string, string> = { '': '자동', done: '완료', part: '일부', miss: '못 함' };

export function ItemSheet({ date, target, check, onClose }: { date: string; target: { kind: Kind; item: Item } | null; check?: Check; onClose: () => void }) {
  const c = useTheme();
  // The app draws under the system navigation bar, so lift the buttons above it.
  const insets = useSafeAreaInsets();
  const [t, setT] = useState('');
  const [s, setS] = useState('');
  const [e, setE] = useState('');
  const [place, setPlace] = useState('');
  const [tr, setTr] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!target) return;
    const x = target.item;
    setT(x.t);
    setS(fm(x.s));
    setE(fm(x.e));
    setPlace(x.place);
    setTr(x.tr);
    setErr('');
  }, [target]);

  if (!target) return null;
  const { kind, item } = target;
  const valid = (v: string) => /^\d{1,2}:\d{2}$/.test(v.trim());

  const save = async () => {
    if (!valid(s) || !valid(e)) return setErr('시간은 15:30처럼 적어 주세요.');
    let start = hm(s.trim());
    let end = hm(e.trim());
    if (item.s >= 1440 && start < 360) start += 1440;
    if (end <= start) end += 1440;
    await editItem(date, kind, item.id, { t: t.trim() || item.t, s: start, e: end, place: place.trim(), tr: tr.trim() });
    onClose();
  };

  const cycleCheck = () =>
    updateDay(date, (d) => {
      const next = CHECK_ORDER[(CHECK_ORDER.indexOf(d.checks[item.id] ?? '') + 1) % CHECK_ORDER.length];
      if (next) d.checks[item.id] = next;
      else delete d.checks[item.id];
    });

  // Only fields that share a row stretch; a lone field must keep its own height or the rows overlap.
  const field = (label: string, value: string, set: (v: string) => void, extra?: object, inRow = true) => (
    <View style={inRow ? { flex: 1 } : undefined}>
      <Text style={[st.label, { color: c.ink }]}>{label}</Text>
      <TextInput value={value} onChangeText={set} style={[st.input, { borderColor: c.line, color: c.ink }]} placeholderTextColor={c.mute} {...extra} />
    </View>
  );

  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="닫기" />
      <KeyboardAvoidingView behavior="padding" style={[st.sheet, { backgroundColor: c.bg, paddingBottom: 20 + insets.bottom }]}>
        <Text style={[st.h, { color: c.ink }]}>
          {NAME[kind]} 고치기{item.auto ? ' · 자동 기록' : ''}
        </Text>
        {field('내용', t, setT, undefined, false)}
        <View style={st.row}>
          {field('시작', s, setS, { keyboardType: 'numbers-and-punctuation', placeholder: '15:00' })}
          {field('끝', e, setE, { keyboardType: 'numbers-and-punctuation', placeholder: '16:00' })}
        </View>
        {kind !== 'phone' && (
          <View style={st.row}>
            {field('장소', place, setPlace, { placeholder: '예: 헬스장' })}
            {field('교통', tr, setTr, { placeholder: '예: 버스' })}
          </View>
        )}
        {!!err && <Text style={{ color: c.ph, marginTop: 8 }}>{err}</Text>}
        <View style={st.acts}>
          <Btn
            label="삭제"
            bg={c.ph}
            fg="#fff"
            onPress={async () => {
              await deleteItem(date, kind, item.id);
              onClose();
            }}
          />
          {kind === 'plan' && <Btn label={`체크: ${CHECK_LABEL[check ?? '']}`} bg={c.soft} fg={c.ink} onPress={cycleCheck} />}
          <View style={{ flex: 1 }} />
          <Btn label="저장" bg={c.co} fg={c.coInk} onPress={save} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Btn({ label, bg, fg, onPress }: { label: string; bg: string; fg: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.btn, { backgroundColor: bg, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0006' },
  sheet: { padding: 20, paddingBottom: 34, borderTopLeftRadius: 18, borderTopRightRadius: 18, gap: 4 },
  h: { fontSize: 20, fontWeight: '800', marginBottom: 6 },
  label: { fontSize: 14, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  input: { height: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  row: { flexDirection: 'row', gap: 10 },
  acts: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'center' },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
