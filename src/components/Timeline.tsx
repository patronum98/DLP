import { Pressable, StyleSheet, Text, View } from 'react-native';

import { pad, fm, nowMin } from '../lib/time';
import type { PlanStatus } from '../lib/stats';
import type { Day, Item, Kind } from '../lib/types';
import { useTheme } from './theme';

/** One hour is this many points tall. */
const PX = 1.0;
const GUTTER = 40;

type Placed = { x: Item; lane: number; lanes: number };

/** Side-by-side lanes only inside a cluster of overlapping items, so one overlap does not narrow the whole column. */
function lanes(list: Item[]): Placed[] {
  const sorted = [...list].sort((a, b) => a.s - b.s);
  const out: Placed[] = [];
  let group: Placed[] = [];
  let ends: number[] = [];
  let groupEnd = -1;
  const flush = () => {
    for (const g of group) g.lanes = ends.length;
    out.push(...group);
    group = [];
    ends = [];
  };
  for (const x of sorted) {
    if (group.length && x.s >= groupEnd) flush();
    let lane = ends.findIndex((e) => e <= x.s);
    if (lane < 0) {
      lane = ends.length;
      ends.push(0);
    }
    ends[lane] = x.e;
    groupEnd = group.length ? Math.max(groupEnd, x.e) : x.e;
    group.push({ x, lane, lanes: 1 });
  }
  flush();
  return out;
}

const MARK = { done: '✓', part: '△', miss: '✕' } as const;

export function Timeline({ day, date, plans, onPress }: { day: Day; date: string; plans: PlanStatus[]; onPress: (k: Kind, x: Item) => void }) {
  const c = useTheme();
  const all = [...day.plan, ...day.act, ...day.phone];
  let h0 = 6;
  let h1 = 24;
  for (const x of all) {
    h0 = Math.min(h0, Math.floor(x.s / 60));
    h1 = Math.max(h1, Math.ceil(x.e / 60));
  }
  const top = (m: number) => (m - h0 * 60) * PX;
  const height = (h1 - h0) * 60 * PX;
  const now = nowMin(date);
  const hours = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i);

  const column = (kind: Kind) => (
    <View style={[st.col, { borderLeftColor: c.line, height }]}>
      {hours.map((h) => (
        <View key={h} style={[st.rule, { top: top(h * 60), borderTopColor: c.line }]} />
      ))}
      {lanes(day[kind]).map(({ x, lane, lanes: n }) => {
        const h = Math.max(22, (x.e - x.s) * PX - 2);
        const ps = kind === 'plan' ? plans.find((p) => p.id === x.id) : undefined;
        const look =
          kind === 'plan'
            ? { backgroundColor: c.coTint, borderColor: c.co, borderWidth: 1.5, borderStyle: ps?.st === 'miss' ? ('dashed' as const) : ('solid' as const), opacity: ps?.st === 'miss' ? 0.6 : 1 }
            : kind === 'act'
              ? x.move
                ? { backgroundColor: 'transparent', borderLeftWidth: 2, borderColor: c.co, borderStyle: 'dashed' as const }
                : { backgroundColor: c.co }
              : { backgroundColor: c.phTint, borderLeftWidth: 4, borderLeftColor: c.ph };
        const ink = kind === 'act' && !x.move ? c.coInk : kind === 'act' ? c.co : c.ink;
        const sub = [`${fm(x.s)}–${fm(x.e)}`, x.place && !x.move ? `@${x.place}` : ''].filter(Boolean).join(' ');
        return (
          <Pressable
            key={x.id}
            accessibilityRole="button"
            accessibilityLabel={`${x.t} ${sub}`}
            onPress={() => onPress(kind, x)}
            style={[st.item, look, { top: top(x.s) + 1, height: h, left: `${(lane * 100) / n}%`, width: `${100 / n}%` }]}
          >
            <Text numberOfLines={1} style={[st.title, { color: ink, textDecorationLine: ps?.st === 'miss' ? 'line-through' : 'none', paddingRight: ps && ps.st !== 'wait' ? 18 : 0 }]}>
              {x.t}
            </Text>
            {h > 36 && (
              <Text numberOfLines={1} style={[st.sub, { color: ink }]}>
                {sub}
              </Text>
            )}
            {ps && ps.st !== 'wait' && (
              <View style={[st.mark, { backgroundColor: ps.st === 'done' ? c.co : ps.st === 'part' ? c.amb : c.mute }]}>
                <Text style={[st.markText, { color: ps.st === 'done' ? c.coInk : '#fff' }]}>{MARK[ps.st]}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={[st.sheet, { borderColor: c.line }]}>
      <View style={[st.heads, { borderBottomColor: c.line, backgroundColor: c.bg }]}>
        <View style={{ width: GUTTER }} />
        <Head label="계획" swatch={{ borderWidth: 1.5, borderColor: c.co, backgroundColor: c.coTint }} color={c.ink} flex={1} />
        <Head label="실제" swatch={{ backgroundColor: c.co }} color={c.ink} flex={1} />
        <Head label="폰" swatch={{ backgroundColor: c.ph }} color={c.ink} flex={0.62} />
      </View>
      <View style={{ flexDirection: 'row', height }}>
        <View style={{ width: GUTTER }}>
          {hours.map((h) => (
            <Text key={h} style={[st.hour, { top: top(h * 60) - (h === h0 ? 0 : 8), color: c.mute }]}>
              {pad(h % 24)}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1 }}>{column('plan')}</View>
        <View style={{ flex: 1 }}>{column('act')}</View>
        <View style={{ flex: 0.62 }}>{column('phone')}</View>
        {now > h0 * 60 && now < h1 * 60 && (
          <View pointerEvents="none" style={[st.now, { top: top(now), left: GUTTER, backgroundColor: c.ph }]} />
        )}
      </View>
    </View>
  );
}

function Head({ label, swatch, color, flex }: { label: string; swatch: object; color: string; flex: number }) {
  return (
    <View style={[st.head, { flex }]}>
      <View style={[st.swatch, swatch]} />
      <Text style={[st.headText, { color }]}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  heads: { flexDirection: 'row', borderBottomWidth: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 6 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  headText: { fontSize: 14, fontWeight: '700' },
  hour: { position: 'absolute', right: 8, fontSize: 12, fontVariant: ['tabular-nums'] },
  col: { borderLeftWidth: 1, position: 'relative' },
  rule: { position: 'absolute', left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  item: { position: 'absolute', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', marginHorizontal: 2 },
  title: { fontSize: 12, fontWeight: '700' },
  sub: { fontSize: 11, opacity: 0.85 },
  mark: { position: 'absolute', top: 3, right: 3, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  markText: { fontSize: 11, fontWeight: '800' },
  now: { position: 'absolute', right: 0, height: 2 },
});
