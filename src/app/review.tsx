import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, type ScrollViewInstance, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarSheet } from '../components/CalendarSheet';
import { MenuButton } from '../components/AppMenu';
import { PeriodFeedback } from '../components/PeriodFeedback';
import { PortraitCard } from '../components/PortraitCard';
import { UsageGrid } from '../components/Timeline';
import { useTheme } from '../components/theme';
import { aiReady, evaluate, portrait } from '../lib/ai';
import { setSelected, useSelected } from '../lib/selected';
import { notes, stats } from '../lib/stats';
import { useDay } from '../lib/store';
import type { Period } from '../lib/period';
import { dur, fromYmd, WEEKDAY } from '../lib/time';

type Level = 'day' | Period;
const LEVELS: [Level, string][] = [
  ['day', '하루'],
  ['week', '주간'],
  ['month', '월간'],
  ['year', '연간'],
];

/** 피드백: one day, or a whole week, month or year. */
export default function Feedback() {
  const c = useTheme();
  const date = useSelected();
  const [level, setLevel] = useState<Level>('day');
  const [anchor, setAnchor] = useState(date);
  const choose = (l: Level) => {
    if (l !== 'day' && level === 'day') setAnchor(date);
    setLevel(l);
  };
  const header = (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[st.h1, { color: c.ink, flex: 1 }]}>피드백</Text>
        <MenuButton />
      </View>
      <View accessibilityRole="tablist" style={[st.seg, { backgroundColor: c.soft }]}>
        {LEVELS.map(([l, label]) => {
          const on = l === level;
          return (
            <Pressable key={l} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => choose(l)} style={[st.segBtn, on && { backgroundColor: c.bg, borderColor: c.line }]}>
              <Text style={{ color: on ? c.ink : c.mute, fontWeight: on ? '800' : '600', fontSize: 15 }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
  if (level === 'day') return <DayFeedback header={header} />;
  return (
    <PeriodFeedback
      kind={level}
      anchor={anchor}
      onAnchor={setAnchor}
      onOpenDay={(d) => {
        setSelected(d);
        setLevel('day');
      }}
      header={header}
    />
  );
}

function DayFeedback({ header }: { header: ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const date = useSelected();
  const [day, update] = useDay(date);
  const [memo, setMemo] = useState(day.memo);
  const [diary, setDiary] = useState(day.diary);
  const [busy, setBusy] = useState<'' | 'eval' | 'portrait'>('');
  const [err, setErr] = useState('');
  const [calendar, setCalendar] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Where the notes card and each box sit, so a tapped box can be scrolled above the keyboard.
  const scroll = useRef<ScrollViewInstance>(null);
  const cardY = useRef(0);
  const fieldY = useRef({ memo: 0, diary: 0 });
  const reveal = (k: 'memo' | 'diary') => setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, cardY.current + fieldY.current[k] - 40), animated: true }), 250);

  // Keep the text boxes in step when the day changes or a prompt-bar "메모 …" lands.
  useEffect(() => setMemo(day.memo), [day.memo]);
  useEffect(() => setDiary(day.diary), [day.diary]);

  const saveText = (k: 'memo' | 'diary', v: string) => {
    (k === 'memo' ? setMemo : setDiary)(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update((d) => void (d[k] = v)), 500);
  };

  const S = stats(day, date);
  const pc = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);
  const meters: [string, number, string, string][] = [
    ['계획 이행', S.rate ?? 0, pc(S.rate), c.co],
    ['기록한 시간', S.planMin ? Math.min(1, S.actMin / S.planMin) : 0, dur(S.actMin), c.co],
    ['계획 밖 활동', S.actMin ? S.unplannedMin / S.actMin : 0, dur(S.unplannedMin), c.amb],
    ['폰 사용', Math.min(1, S.phoneMin / 300), dur(S.phoneMin), c.ph],
    ['이동', Math.min(1, S.moveMin / 180), `${dur(S.moveMin)}${S.moves.length ? ` · ${S.moves.length}번` : ''}`, c.mute],
  ];

  const ask = async (what: 'eval' | 'portrait') => {
    setBusy(what);
    setErr('');
    try {
      if (what === 'eval') {
        const text = await evaluate(day, date);
        await update((d) => void (d.aiEval = text));
      } else {
        const p = await portrait(day, date);
        await update((d) => void (d.portrait = p));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Claude에게 묻지 못했어요.');
    } finally {
      setBusy('');
    }
  };

  const d = fromYmd(date);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        ref={scroll}
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32, gap: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        {header}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="달력 열기"
          onPress={() => setCalendar(true)}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, alignSelf: 'center', minHeight: 44, justifyContent: 'center' })}
        >
          <Text style={[st.date, { color: c.ink }]}>
            {d.getMonth() + 1}월 {d.getDate()}일 {WEEKDAY[d.getDay()]}요일 <Text style={{ color: c.mute, fontSize: 15 }}>▾</Text>
          </Text>
        </Pressable>

        <View style={[st.card, { borderColor: c.line }]}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <Text style={[st.h2, { color: c.ink }]}>시간 평가</Text>
            <Text style={[st.big, { color: c.co }]}>{S.score ?? '–'}</Text>
          </View>
          <View style={{ gap: 12, marginVertical: 10 }}>
            {meters.map(([label, v, text, color]) => (
              <View key={label} style={st.meter}>
                <Text style={{ width: 86, color: c.ink, fontSize: 14 }}>{label}</Text>
                <View style={[st.bar, { backgroundColor: c.soft }]}>
                  <View style={{ width: `${Math.round(v * 100)}%`, height: '100%', backgroundColor: color, borderRadius: 5 }} />
                </View>
                <Text style={{ color: c.ink, fontWeight: '700', fontSize: 14, fontVariant: ['tabular-nums'] }}>{text}</Text>
              </View>
            ))}
          </View>
          {notes(day, S).map((n) => (
            <Text key={n} style={{ color: c.ink, fontSize: 15, lineHeight: 22, marginTop: 4 }}>
              • {n}
            </Text>
          ))}
          {aiReady && <AskBtn label="AI 평가 받기" busy={busy === 'eval'} onPress={() => ask('eval')} />}
          {!!day.aiEval && <Text style={[st.ai, { color: c.ink, borderTopColor: c.line }]}>{day.aiEval}</Text>}
        </View>

        <UsageGrid phone={day.phone} />

        <View style={[st.card, { borderColor: c.line }]} onLayout={(e) => (cardY.current = e.nativeEvent.layout.y)}>
          <Text style={[st.h2, { color: c.ink }]}>하루 마무리</Text>
          <Text style={[st.label, { color: c.ink }]}>메모</Text>
          <TextInput
            multiline
            value={memo}
            onLayout={(e) => (fieldY.current.memo = e.nativeEvent.layout.y)}
            onFocus={() => reveal('memo')}
            onChangeText={(v) => saveText('memo', v)}
            placeholder="떠오른 것, 할 일, 기억할 것"
            placeholderTextColor={c.mute}
            style={[st.area, { borderColor: c.line, color: c.ink }]}
          />
          <Text style={[st.label, { color: c.ink }]}>일기</Text>
          <TextInput
            multiline
            value={diary}
            onLayout={(e) => (fieldY.current.diary = e.nativeEvent.layout.y)}
            onFocus={() => reveal('diary')}
            onChangeText={(v) => saveText('diary', v)}
            placeholder="오늘 하루는 어땠나요?"
            placeholderTextColor={c.mute}
            style={[st.area, { borderColor: c.line, color: c.ink, minHeight: 150 }]}
          />
          {aiReady && <AskBtn label="AI가 그린 오늘의 나" busy={busy === 'portrait'} onPress={() => ask('portrait')} />}
          {day.portrait && <PortraitCard p={day.portrait} />}
        </View>
        {!!err && <Text style={{ color: c.ph, fontWeight: '700' }}>{err}</Text>}
      </ScrollView>
      <CalendarSheet visible={calendar} selected={date} onPick={setSelected} onClose={() => setCalendar(false)} />
    </KeyboardAvoidingView>
  );
}

function AskBtn({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={({ pressed }) => [st.btn, { backgroundColor: c.co, opacity: busy || pressed ? 0.6 : 1 }]}>
      {busy ? <ActivityIndicator color={c.coInk} /> : <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 15 }}>{label}</Text>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  date: { fontSize: 18, fontWeight: '800' },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  h2: { fontSize: 20, fontWeight: '800' },
  big: { fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  card: { borderWidth: 1, borderRadius: 14, padding: 16 },
  meter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  btn: { minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 14, paddingHorizontal: 16 },
  ai: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, fontSize: 15, lineHeight: 23 },
  label: { fontSize: 14, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  area: { minHeight: 90, borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16, textAlignVertical: 'top' },
});
