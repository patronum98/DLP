import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { LEADS, leadLabel } from '../lib/alerts';
import { addItem, deleteItems, editItem } from '../lib/commands';
import { useNotify } from '../lib/notify';
import { updateDay } from '../lib/store';
import { NAME, type Check, type Item, type Kind } from '../lib/types';
import { BottomSheet } from './BottomSheet';
import { ColorPicker, colorName, itemColors } from './ColorPicker';
import { DateTimeWheel, dateLabel, dayDiff, fromAbs, timeLabel } from './DateTimeWheel';
import { useTheme } from './theme';

const CHECK_ORDER: (Check | '')[] = ['', 'done', 'part', 'miss'];
const CHECK_LABEL: Record<string, string> = { '': '자동', done: '완료', part: '일부', miss: '못 함' };

export function ItemSheet({
  date,
  target,
  check,
  onClose,
  onDelete,
  kinds = ['plan', 'act'],
  planning = false,
}: {
  date: string;
  target: { kind: Kind; item: Item; isNew?: boolean } | null;
  check?: Check;
  onClose: () => void;
  /** Deletes through the screen, which shows an undo. */
  onDelete: (kind: Kind, items: Item[]) => void;
  /** What a new item can be: 계획하기 makes plans only, Today records 실제 only. */
  kinds?: Kind[];
  /** In 계획하기 there is nothing to check off yet, so the 완료 button is left out. */
  planning?: boolean;
}) {
  const c = useTheme();
  const [t, setT] = useState('');
  // Start and end as minutes from midnight of `date` (the day being viewed); either may fall on another day.
  const [s, setS] = useState(0);
  const [e, setE] = useState(0);
  const [wheel, setWheel] = useState<'start' | 'end' | null>(null);
  const [err, setErr] = useState('');
  const [kindSel, setKindSel] = useState<Kind>('plan');
  const [color, setColor] = useState<string | undefined>(undefined);
  const [palette, setPalette] = useState(false);
  // Plans: minutes before to be alerted; undefined follows the setting, -1 is none.
  const [alarm, setAlarm] = useState<number | undefined>(undefined);
  const notify = useNotify();

  useEffect(() => {
    if (!target) return;
    const x = target.item;
    setT(x.t);
    setS(x.s);
    setE(x.e);
    setWheel(null);
    setErr('');
    setKindSel(target.kind);
    setColor(x.color);
    setAlarm(x.alarm);
  }, [target]);

  if (!target) return null;
  const { item, isNew } = target;
  // A new item can still be moved to another column before saving.
  const kind = isNew ? (kinds.includes(kindSel) ? kindSel : kinds[0]) : target.kind;
  const start = fromAbs(date, s);
  const end = fromAbs(date, e);
  const bad = e <= s ? '끝 시간이 시작보다 늦어야 해요.' : e - s > 1440 ? '일정은 24시간까지 넣을 수 있어요.' : '';

  // Moving the start keeps the length, as phone calendars do; the end moves on its own.
  const pickStart = (d: string, m: number) => {
    const ns = dayDiff(date, d) * 1440 + m;
    setE(ns + (e - s));
    setS(ns);
    setErr('');
  };
  const pickEnd = (d: string, m: number) => {
    setE(dayDiff(date, d) * 1440 + m);
    setErr('');
  };
  const openWheel = (w: 'start' | 'end') => {
    Keyboard.dismiss();
    setWheel(wheel === w ? null : w);
  };

  const save = async () => {
    if (isNew && !t.trim()) return setErr('내용을 적어 주세요. 예: 운동');
    if (bad) return setErr(bad);
    const fields = {
      t: t.trim() || item.t,
      s,
      e,
      color: kind === 'phone' ? undefined : color,
      place: kind === 'phone' ? '' : item.place,
      tr: kind === 'phone' ? '' : item.tr,
      alarm: kind === 'plan' ? alarm : undefined,
    };
    // An item stays on the day it was made for, including one that runs past midnight;
    // starting on another day moves it to that day.
    const stay = s >= 0 && (s < 1440 || (!isNew && item.s >= 1440 && s < 2880));
    const shift = stay ? 0 : dayDiff(date, start.date) * 1440;
    const moved = { ...fields, s: s - shift, e: e - shift };
    if (isNew) await addItem(stay ? date : start.date, kind, moved);
    else if (stay) await editItem(date, kind, item.id, fields);
    else {
      await deleteItems(date, kind, [item.id]);
      await addItem(start.date, kind, { ...moved, auto: undefined });
    }
    onClose();
  };

  const cycleCheck = () =>
    updateDay(date, (d) => {
      const next = CHECK_ORDER[(CHECK_ORDER.indexOf(d.checks[item.id] ?? '') + 1) % CHECK_ORDER.length];
      if (next) d.checks[item.id] = next;
      else delete d.checks[item.id];
    });

  return (
    <BottomSheet onClose={onClose} style={{ gap: 4 }}>
      <Text style={[st.h, { color: c.ink }]}>{isNew ? `${kind === 'act' ? '한 일' : '일정'} 추가` : `${NAME[kind]} 고치기${item.cal ? ` · ${item.cal}` : item.auto ? ' · 자동 기록' : ''}`}</Text>
      {isNew && kinds.length > 1 && (
        <View style={[st.row, { marginBottom: 2 }]}>
          {(['plan', 'act'] as const).map((k) => (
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
      <Text style={[st.label, { color: c.ink }]}>내용</Text>
      <View style={st.row}>
        {kind !== 'phone' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`색상: ${colorName(color)}. 눌러서 바꾸기`}
            onPress={() => {
              Keyboard.dismiss();
              setPalette(true);
            }}
            style={({ pressed }) => [st.colorBtn, { borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={[st.colorDot, { backgroundColor: itemColors(c, color).solid }]} />
          </Pressable>
        )}
        <TextInput
          value={t}
          onChangeText={setT}
          onFocus={() => setWheel(null)}
          autoFocus={isNew}
          placeholder={kind === 'phone' ? '예: 유튜브' : '예: 운동'}
          returnKeyType="done"
          placeholderTextColor={c.mute}
          style={[st.input, { flex: 1, borderColor: c.line, color: c.ink }]}
        />
      </View>
      <ColorPicker visible={palette} value={color} onPick={setColor} onClose={() => setPalette(false)} />
      <View style={[st.when, { borderBottomColor: c.line }]}>
        <When label="시작" date={start.date} min={start.min} on={wheel === 'start'} onPress={() => openWheel('start')} />
        <Text style={[st.arrow, { color: c.mute }]}>›</Text>
        <When label="끝" date={end.date} min={end.min} on={wheel === 'end'} warn={!!bad} onPress={() => openWheel('end')} />
      </View>
      {wheel === 'start' && <DateTimeWheel date={start.date} min={start.min} onChange={pickStart} />}
      {wheel === 'end' && <DateTimeWheel date={end.date} min={end.min} onChange={pickEnd} />}
      {kind === 'plan' && (
        <>
          <Text style={[st.label, { color: c.ink }]}>알림</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
            {[{ v: undefined, label: `기본 (${notify.planLead == null ? '끔' : leadLabel(notify.planLead)})` }, { v: -1, label: '없음' }, ...LEADS.map((m) => ({ v: m, label: leadLabel(m) }))].map(
              (o) => {
                const on = o.v === alarm;
                return (
                  <Pressable
                    key={o.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`알림 ${o.label}`}
                    onPress={() => setAlarm(o.v)}
                    style={[st.chip, { borderColor: on ? c.co : c.line, backgroundColor: on ? c.coTint : 'transparent' }]}
                  >
                    <Text style={{ color: on ? c.co : c.ink, fontWeight: on ? '800' : '600', fontSize: 14 }}>{o.label}</Text>
                  </Pressable>
                );
              },
            )}
          </ScrollView>
        </>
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
        {kind === 'plan' && !isNew && !planning && <Btn label={`체크: ${CHECK_LABEL[check ?? '']}`} bg={c.soft} fg={c.ink} onPress={cycleCheck} />}
        <View style={{ flex: 1 }} />
        <Btn label={isNew ? '추가' : '저장'} bg={c.co} fg={c.coInk} onPress={save} />
      </View>
    </BottomSheet>
  );
}

/** One side of the start › end row: the date small, the time large; the side being changed is blue. */
function When({ label, date, min, on, warn, onPress }: { label: string; date: string; min: number; on: boolean; warn?: boolean; onPress: () => void }) {
  const c = useTheme();
  const color = warn ? c.ph : on ? c.co : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={`${label} ${dateLabel(date)} ${timeLabel(min)}`}
      onPress={onPress}
      style={({ pressed }) => [st.whenBtn, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: on || warn ? color : c.ink, fontSize: 15 }}>{dateLabel(date)}</Text>
      <Text style={{ color, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{timeLabel(min)}</Text>
    </Pressable>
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
  h: { fontSize: 20, fontWeight: '800', marginBottom: 6 },
  label: { fontSize: 14, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  input: { height: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  row: { flexDirection: 'row', gap: 10 },
  when: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  whenBtn: { flex: 1, paddingVertical: 6, gap: 2 },
  colorBtn: { width: 46, height: 46, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  colorDot: { width: 24, height: 24, borderRadius: 6 },
  arrow: { fontSize: 30, paddingHorizontal: 8 },
  seg: { flex: 1, minHeight: 40, borderWidth: 1.5, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  acts: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
