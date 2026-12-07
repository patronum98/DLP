import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { addItem, editItem } from '../lib/commands';
import { updateDay } from '../lib/store';
import { fm, hm } from '../lib/time';
import { NAME, type Check, type Item, type Kind } from '../lib/types';
import { useTheme } from './theme';

const CHECK_ORDER: (Check | '')[] = ['', 'done', 'part', 'miss'];
const CHECK_LABEL: Record<string, string> = { '': '자동', done: '완료', part: '일부', miss: '못 함' };

export function ItemSheet({
  date,
  target,
  check,
  onClose,
  onDelete,
}: {
  date: string;
  target: { kind: Kind; item: Item; isNew?: boolean } | null;
  check?: Check;
  onClose: () => void;
  /** Deletes through the screen, which shows an undo. */
  onDelete: (kind: Kind, items: Item[]) => void;
}) {
  const c = useTheme();
  // The app draws under the system navigation bar, so lift the buttons above it.
  const insets = useSafeAreaInsets();
  const [t, setT] = useState('');
  const [s, setS] = useState('');
  const [e, setE] = useState('');
  const [place, setPlace] = useState('');
  const [tr, setTr] = useState('');
  const [err, setErr] = useState('');
  const [kindSel, setKindSel] = useState<Kind>('plan');

  useEffect(() => {
    if (!target) return;
    const x = target.item;
    setT(x.t);
    setS(fm(x.s));
    setE(fm(x.e));
    setPlace(x.place);
    setTr(x.tr);
    setErr('');
    setKindSel(target.kind);
  }, [target]);

  if (!target) return null;
  const { item, isNew } = target;
  // A new item can still be moved to another column before saving.
  const kind = isNew ? kindSel : target.kind;
  const valid = (v: string) => /^\d{1,2}:\d{2}$/.test(v.trim());

  const save = async () => {
    if (isNew && !t.trim()) return setErr('내용을 적어 주세요. 예: 운동');
    if (!valid(s) || !valid(e)) return setErr('시간은 15:30처럼 적어 주세요.');
    let start = hm(s.trim());
    let end = hm(e.trim());
    if (item.s >= 1440 && start < 360) start += 1440;
    if (end <= start) end += 1440;
    const fields = { t: t.trim() || item.t, s: start, e: end, place: kind === 'phone' ? '' : place.trim(), tr: kind === 'phone' ? '' : tr.trim() };
    if (isNew) await addItem(date, kind, fields);
    else await editItem(date, kind, item.id, fields);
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
        <Text style={[st.h, { color: c.ink }]}>{isNew ? `${fm(item.s)}에 추가` : `${NAME[kind]} 고치기${item.auto ? ' · 자동 기록' : ''}`}</Text>
        {isNew && (
          <View style={[st.row, { marginBottom: 2 }]}>
            {(['plan', 'act', 'phone'] as const).map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: k === kind }}
                onPress={() => setKindSel(k)}
                style={[st.seg, { borderColor: k === kind ? c.co : c.line, backgroundColor: k === kind ? c.co : 'transparent' }]}
              >
                <Text style={{ color: k === kind ? c.coInk : c.ink, fontWeight: '700' }}>{NAME[k]}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {field('내용', t, setT, isNew ? { autoFocus: true, placeholder: kind === 'phone' ? '예: 유튜브' : '예: 운동', returnKeyType: 'done' } : undefined, false)}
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
          {!isNew && (
            <Btn
              label="삭제"
              bg={c.ph}
              fg="#fff"
              onPress={async () => {
                onClose();
                onDelete(kind, [item]);
              }}
            />
          )}
          {kind === 'plan' && !isNew && <Btn label={`체크: ${CHECK_LABEL[check ?? '']}`} bg={c.soft} fg={c.ink} onPress={cycleCheck} />}
          <View style={{ flex: 1 }} />
          <Btn label={isNew ? '추가' : '저장'} bg={c.co} fg={c.coInk} onPress={save} />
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
  seg: { flex: 1, minHeight: 40, borderWidth: 1.5, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  acts: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'center' },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
