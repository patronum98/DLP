import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { aiReady, evaluatePeriod } from '../lib/ai';
import { aggregate, NEXT_NAME, PERIOD_NAME, periodNotes, periodRange, shiftPeriod, type Aggregate, type Bar, type Period, type Reflection } from '../lib/period';
import { useDays, useReflection } from '../lib/store';
import { dur, fromYmd, today, WEEKDAY } from '../lib/time';
import { useTheme, type Theme } from './theme';

/** Feedback on a week, month or year: totals, a score per day (or month), the person's review and Claude's. */
export function PeriodFeedback({ kind, anchor, onAnchor, onOpenDay, header }: { kind: Period; anchor: string; onAnchor: (d: string) => void; onOpenDay: (d: string) => void; header: ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const range = periodRange(kind, anchor);
  const days = useDays(range.dates);
  const t = today();
  const A = days ? aggregate(range, days, t) : null;
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [range.key]);

  const scroll = useRef<ScrollViewInstance>(null);
  const cardY = useRef(0);
  const fieldY = useRef<Record<string, number>>({});
  const reveal = (k: string) => setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, cardY.current + (fieldY.current[k] ?? 0) - 40), animated: true }), 250);

  const isCurrent = range.start <= t && t <= range.end;
  const future = range.start > t;
  const sel = A?.bars.find((b) => b.key === pick);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        ref={scroll}
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32, gap: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        {header}
        <View style={st.nav}>
          <NavBtn c={c} label="‹" a11y={`이전 ${PERIOD_NAME[kind]}`} onPress={() => onAnchor(shiftPeriod(kind, anchor, -1))} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[st.navTitle, { color: c.ink }]}>{range.label}</Text>
            {isCurrent && <Text style={{ color: c.co, fontSize: 12, fontWeight: '700' }}>{kind === 'week' ? '이번 주' : kind === 'month' ? '이번 달' : '올해'}</Text>}
          </View>
          <NavBtn c={c} label="›" a11y={`다음 ${PERIOD_NAME[kind]}`} onPress={() => onAnchor(shiftPeriod(kind, anchor, 1))} />
        </View>

        {!A ? (
          <ActivityIndicator color={c.co} style={{ marginVertical: 40 }} />
        ) : future ? (
          <Text style={{ color: c.mute, fontSize: 15, textAlign: 'center', marginVertical: 30 }}>아직 오지 않은 기간이에요.</Text>
        ) : (
          <>
            <View style={st.tiles}>
              <Tile c={c} label="평균 점수" value={A.avgScore == null ? '–' : `${A.avgScore}`} />
              <Tile c={c} label="계획 이행" value={A.rate == null ? '–' : `${Math.round(A.rate * 100)}%`} sub={A.judged ? `${A.done}/${A.judged}개 지킴` : undefined} />
              <Tile c={c} label="기록한 날" value={`${A.recordedDays}일`} sub={`${A.elapsed}일 중`} />
            </View>

            <View style={[st.card, { borderColor: c.line }]}>
              <Text style={[st.h2, { color: c.ink }]}>{kind === 'year' ? '달마다 평균 점수' : '날마다 점수'}</Text>
              <ScoreChart c={c} bars={A.bars} kind={kind} pick={pick} onPick={(k) => setPick(k === pick ? null : k)} todayStr={t} />
              <View style={{ minHeight: 44, justifyContent: 'center' }}>
                {sel ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ flex: 1, color: c.ink, fontSize: 14 }}>
                      <Text style={{ fontWeight: '800' }}>{sel.long}</Text>
                      {'  '}
                      {sel.score == null ? '기록 없음' : `점수 ${sel.score} · 이행 ${sel.rate == null ? '–' : `${Math.round(sel.rate * 100)}%`}`}
                    </Text>
                    {sel.date && (
                      <Pressable accessibilityRole="button" onPress={() => onOpenDay(sel.date!)} hitSlop={6} style={({ pressed }) => [st.link, { borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
                        <Text style={{ color: c.co, fontWeight: '700', fontSize: 13 }}>하루 보기 ›</Text>
                      </Pressable>
                    )}
                  </View>
                ) : (
                  <Text style={{ color: c.mute, fontSize: 13 }}>막대를 누르면 {kind === 'year' ? '그 달' : '그 날'} 점수를 볼 수 있어요.</Text>
                )}
              </View>
            </View>

            <View style={[st.card, { borderColor: c.line, gap: 12 }]}>
              <Text style={[st.h2, { color: c.ink }]}>시간 흐름</Text>
              <Meter c={c} label="계획한 시간" max={Math.max(A.planMin, A.actMin)} min={A.planMin} color={c.co} />
              <Meter c={c} label="기록한 시간" max={Math.max(A.planMin, A.actMin)} min={A.actMin} color={c.co} />
              <Meter c={c} label="계획 밖 활동" max={Math.max(A.planMin, A.actMin)} min={A.unplannedMin} color={c.amb} />
              <Meter c={c} label="폰 사용" max={Math.max(A.planMin, A.actMin, A.phoneMin)} min={A.phoneMin} color={c.ph} />
              {periodNotes(A).map((n) => (
                <Text key={n} style={{ color: c.ink, fontSize: 15, lineHeight: 22 }}>
                  • {n}
                </Text>
              ))}
              {(A.best || A.worst) && (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {A.best && <DayChip c={c} title="가장 좋았던 날" date={A.best.date} score={A.best.score} onPress={() => onOpenDay(A.best!.date)} />}
                  {A.worst && <DayChip c={c} title="아쉬웠던 날" date={A.worst.date} score={A.worst.score} onPress={() => onOpenDay(A.worst!.date)} />}
                </View>
              )}
            </View>

            {A.topPlans.length > 0 && (
              <View style={[st.card, { borderColor: c.line, gap: 10 }]}>
                <Text style={[st.h2, { color: c.ink }]}>자주 한 계획</Text>
                {A.topPlans.map((p) => (
                  <View key={p.t} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLabel={`${p.t}, ${p.n}번 중 ${p.done}번 지킴`}>
                    <Text numberOfLines={1} style={{ width: 96, color: c.ink, fontSize: 14, fontWeight: '600' }}>
                      {p.t}
                    </Text>
                    <View style={[st.track, { backgroundColor: c.soft }]}>
                      <View style={{ width: `${Math.round((p.done / p.n) * 100)}%`, height: '100%', backgroundColor: c.co, borderRadius: 4 }} />
                    </View>
                    <Text style={{ color: c.ink, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'], minWidth: 64, textAlign: 'right' }}>
                      {p.done}/{p.n}번 지킴
                    </Text>
                  </View>
                ))}
              </View>
            )}

            <ReviewCard kind={kind} rangeKey={range.key} A={A} onLayout={(y) => (cardY.current = y)} onFieldLayout={(k, y) => (fieldY.current[k] = y)} onFocus={reveal} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** One bar per day or month. Days without a record show a short baseline tick; tap a bar for its numbers. */
function ScoreChart({ c, bars, kind, pick, onPick, todayStr }: { c: Theme; bars: Bar[]; kind: Period; pick: string | null; onPick: (k: string) => void; todayStr: string }) {
  const H = 120;
  const gap = kind === 'month' ? 1 : 4;
  const showLabel = (b: Bar, i: number) => kind !== 'month' || i === 0 || (i + 1) % 5 === 0;
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ height: H + 18 }}>
        {/* Recessive guides at 50 and 100; the baseline is the bottom edge. */}
        {[100, 50].map((v) => (
          <View key={v} pointerEvents="none" style={[st.guide, { top: 18 + H * (1 - v / 100), borderColor: c.line }]}>
            <Text style={[st.guideText, { color: c.mute }]}>{v}</Text>
          </View>
        ))}
        <View style={[st.bars, { height: H + 18, marginLeft: 22 }]}>
          {bars.map((b) => {
            const on = b.key === pick;
            const future = !!b.date && b.date > todayStr;
            const h = b.score == null ? 2 : Math.max(4, (b.score / 100) * H);
            return (
              <Pressable
                key={b.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${b.long}, ${b.score == null ? '기록 없음' : `점수 ${b.score}`}`}
                onPress={() => onPick(b.key)}
                style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: gap }}
              >
                {on && b.score != null && <Text style={[st.value, { color: c.ink }]}>{b.score}</Text>}
                <View
                  style={{
                    width: '100%',
                    maxWidth: 28,
                    height: h,
                    borderTopLeftRadius: b.score == null ? 0 : 4,
                    borderTopRightRadius: b.score == null ? 0 : 4,
                    backgroundColor: b.score == null ? (future ? 'transparent' : c.line) : c.co,
                    opacity: pick && !on && b.score != null ? 0.45 : 1,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={[st.bars, { marginLeft: 22, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 4 }]}>
        {bars.map((b, i) => (
          <Text key={b.key} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: b.key === pick ? c.ink : c.mute, fontWeight: b.key === pick ? '800' : '500' }}>
            {showLabel(b, i) ? b.label : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

function ReviewCard({
  kind,
  rangeKey,
  A,
  onLayout,
  onFieldLayout,
  onFocus,
}: {
  kind: Period;
  rangeKey: string;
  A: Aggregate;
  onLayout: (y: number) => void;
  onFieldLayout: (k: string, y: number) => void;
  onFocus: (k: string) => void;
}) {
  const c = useTheme();
  const [r, save] = useReflection(rangeKey);
  const [text, setText] = useState({ keep: '', problem: '', try: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (r) setText({ keep: r.keep, problem: r.problem, try: r.try });
  }, [r, rangeKey]);
  useEffect(() => setErr(''), [rangeKey]);

  const edit = (k: 'keep' | 'problem' | 'try', v: string) => {
    const next = { ...text, [k]: v };
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save((old) => ({ ...old, ...next })), 500);
  };
  const ask = async () => {
    setBusy(true);
    setErr('');
    try {
      const full: Reflection = { ...(r ?? { keep: '', problem: '', try: '' }), ...text };
      const out = await evaluatePeriod(A, full);
      await save((old) => ({ ...old, ...text, aiEval: out }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Claude에게 묻지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const fields: ['keep' | 'problem' | 'try', string, string][] = [
    ['keep', '잘한 점', '계속 이어가고 싶은 것'],
    ['problem', '아쉬운 점', '잘 안 된 것, 왜 그랬는지'],
    ['try', `${NEXT_NAME[kind]} 할 것`, '바꿔 볼 한두 가지'],
  ];
  return (
    <View style={[st.card, { borderColor: c.line }]} onLayout={(e) => onLayout(e.nativeEvent.layout.y)}>
      <Text style={[st.h2, { color: c.ink }]}>{PERIOD_NAME[kind]} 회고</Text>
      {fields.map(([k, label, ph]) => (
        <View key={k} onLayout={(e) => onFieldLayout(k, e.nativeEvent.layout.y)}>
          <Text style={[st.label, { color: c.ink }]}>{label}</Text>
          <TextInput
            multiline
            value={text[k]}
            editable={!!r}
            onFocus={() => onFocus(k)}
            onChangeText={(v) => edit(k, v)}
            placeholder={ph}
            placeholderTextColor={c.mute}
            style={[st.area, { borderColor: c.line, color: c.ink }]}
          />
        </View>
      ))}
      {aiReady && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={ask} style={({ pressed }) => [st.btn, { backgroundColor: c.co, opacity: busy || pressed ? 0.6 : 1 }]}>
          {busy ? <ActivityIndicator color={c.coInk} /> : <Text style={{ color: c.coInk, fontWeight: '700', fontSize: 15 }}>AI {PERIOD_NAME[kind]} 피드백 받기</Text>}
        </Pressable>
      )}
      {!!err && <Text style={{ color: c.ph, fontWeight: '700', marginTop: 10 }}>{err}</Text>}
      {!!r?.aiEval && <Text style={[st.ai, { color: c.ink, borderTopColor: c.line }]}>{r.aiEval}</Text>}
    </View>
  );
}

function Tile({ c, label, value, sub }: { c: Theme; label: string; value: string; sub?: string }) {
  return (
    <View style={[st.tile, { borderColor: c.line }]}>
      <Text style={{ color: c.mute, fontSize: 12, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color: c.ink, fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
      {!!sub && <Text style={{ color: c.mute, fontSize: 12 }}>{sub}</Text>}
    </View>
  );
}

function Meter({ c, label, min, max, color }: { c: Theme; label: string; min: number; max: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={{ width: 86, color: c.ink, fontSize: 14 }}>{label}</Text>
      <View style={[st.track, { backgroundColor: c.soft }]}>
        <View style={{ width: `${max ? Math.round((min / max) * 100) : 0}%`, height: '100%', backgroundColor: color, borderRadius: 4 }} />
      </View>
      <Text style={{ color: c.ink, fontWeight: '700', fontSize: 14, fontVariant: ['tabular-nums'], width: 104, textAlign: 'right' }}>{dur(min)}</Text>
    </View>
  );
}

function DayChip({ c, title, date, score, onPress }: { c: Theme; title: string; date: string; score: number; onPress: () => void }) {
  const d = fromYmd(date);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.dayChip, { borderColor: c.line, backgroundColor: pressed ? c.soft : 'transparent' }]}>
      <Text style={{ color: c.mute, fontSize: 12, fontWeight: '700' }}>{title}</Text>
      <Text style={{ color: c.ink, fontSize: 15, fontWeight: '800' }}>
        {d.getMonth() + 1}월 {d.getDate()}일 ({WEEKDAY[d.getDay()]})
      </Text>
      <Text style={{ color: c.mute, fontSize: 13 }}>점수 {score} ›</Text>
    </Pressable>
  );
}

function NavBtn({ c, label, a11y, onPress }: { c: Theme; label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={6} style={({ pressed }) => [st.navBtn, { borderColor: c.line, opacity: pressed ? 0.5 : 1 }]}>
      <Text style={{ color: c.ink, fontSize: 22, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navTitle: { fontSize: 18, fontWeight: '800' },
  navBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 12, gap: 2 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16 },
  h2: { fontSize: 20, fontWeight: '800' },
  guide: { position: 'absolute', left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  guideText: { position: 'absolute', left: 0, top: -7, fontSize: 10, fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  value: { fontSize: 12, fontWeight: '800', marginBottom: 3, fontVariant: ['tabular-nums'] },
  link: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  dayChip: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 10, gap: 2 },
  label: { fontSize: 14, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  area: { minHeight: 70, borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16, textAlignVertical: 'top' },
  btn: { minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 14, paddingHorizontal: 16 },
  ai: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, fontSize: 15, lineHeight: 23 },
});
