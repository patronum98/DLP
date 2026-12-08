import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePinchGesture } from 'react-native-gesture-handler';
import { BottomSheet } from './BottomSheet';
import { itemColors } from './ColorPicker';
import { Gesture } from './Gesture';

import { appTotals, lanes, phoneBlocks, type AppUse, type PhoneBlock } from '../lib/layout';
import type { PlanStatus } from '../lib/stats';
import { dur, fm, nowMin, pad } from '../lib/time';
import type { Day, Item, Kind } from '../lib/types';
import { useTheme, type Theme } from './theme';

const GUTTER = 30;
/** Shortest box, in points, so a 3-minute item still has room for its name. */
const MIN_BOX = 24;
/** Zoom is points per minute. 1 shows an hour as 60 points. */
const ZOOM_MIN = 0.7;
const ZOOM_MAX = 6;
const STEPS = [0.7, 1, 1.6, 2.5, 4, 6];
const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
/** Kept across screen switches for the life of the app. */
let lastZoom = 1;

const MARK = { done: '✓', part: '△', miss: '✕' } as const;

/**
 * `onZoomStep(ratio, focalY)` lets the screen keep the pinched spot under the fingers:
 * focalY is in timeline-body points before the change, or null when a button was used.
 */
export function Timeline({
  day,
  date,
  plans,
  onPress,
  onAdd,
  onDelete,
  onMove,
  onDragging,
  onZoomStep,
  fitHeight,
  showPhone = false,
  onAutoScroll,
}: {
  day: Day;
  date: string;
  plans: PlanStatus[];
  onPress: (k: Kind, x: Item) => void;
  /** Tapping an empty spot in a column: the minute tapped, snapped to the grid. */
  onAdd?: (k: Kind, minute: number) => void;
  /** "모두 삭제" in a phone block: delete right away (the screen offers undo). */
  onDelete?: (k: Kind, items: Item[]) => void;
  /** Long-press and drag an item to a new time; called once, on release. */
  onMove?: (k: Kind, x: Item, s: number, e: number) => void;
  /** True while an item is being dragged, so the screen can stop scrolling. */
  onDragging?: (on: boolean) => void;
  onZoomStep?: (ratio: number, focalY: number | null, bodyY: number) => void;
  /** When set, draw the whole day within this many points (used while the month calendar is open). */
  fitHeight?: number;
  /** Draw the phone column too (the Today screen leaves it out). */
  showPhone?: boolean;
  /** When a day opens: where (in points from the top of the timeline) the morning or the current time is. */
  onAutoScroll?: (y: number) => void;
}) {
  const c = useTheme();
  // userZ is the zoom the person chose; Z is what is drawn (smaller while squeezed to fit).
  const [userZ, setZ] = useState(lastZoom);
  const [block, setBlock] = useState<PhoneBlock | null>(null);
  const zRef = useRef(userZ);
  const base = useRef(userZ);
  const bodyY = useRef(0);
  // Long-press drag: which item, where the finger started, how far it has moved (points).
  const [drag, setDrag] = useState<{ kind: Kind; x: Item; y0: number; dy: number } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const layers = useRef<Partial<Record<Kind, React.ComponentRef<typeof View> | null>>>({});

  const apply = (next: number, focal: number | null) => {
    const z = clamp(next);
    const ratio = z / zRef.current;
    if (Math.abs(ratio - 1) < 0.001) return;
    onZoomStep?.(ratio, focal, bodyY.current);
    zRef.current = z;
    lastZoom = z;
    setZ(z);
  };

  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: () => {
      base.current = zRef.current;
    },
    onUpdate: (e) => !fitHeight && apply(base.current * e.scale, e.focalY),
  });

  const all = [...day.plan, ...day.act, ...(showPhone ? day.phone : [])];
  // Always midnight to midnight; only items that run past midnight stretch the end.
  const h0 = 0;
  let h1 = 24;
  for (const x of all) h1 = Math.max(h1, Math.ceil(x.e / 60));
  // While the month calendar is open the whole day is squeezed into the space left (fitHeight).
  const Z = fitHeight ? Math.min(userZ, Math.max(0.2, fitHeight / ((h1 - h0) * 60))) : userZ;
  const top = (m: number) => (m - h0 * 60) * Z;
  const height = (h1 - h0) * 60 * Z;
  const now = nowMin(date);
  const minLen = MIN_BOX / Z;

  // The day runs from 0:00, so open it near now (today) or the first item / 7:00 (other days).
  const pendingScroll = useRef(true);
  const firstMin = now > 0 && now < 1e9 ? now - 60 : Math.min(7 * 60, ...all.map((x) => x.s));
  const autoScroll = () => {
    if (!pendingScroll.current || fitHeight) return;
    pendingScroll.current = false;
    onAutoScroll?.(bodyY.current + Math.max(0, top(firstMin)));
  };
  useEffect(() => {
    pendingScroll.current = true;
    if (bodyY.current) autoScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  // Finer grid as you zoom in: every hour, then half hour, quarter hour, five minutes.
  const step = Z >= 4 ? 5 : Z >= 2.5 ? 15 : Z >= 1.6 ? 30 : 60;
  const labelStep = Z >= 4 ? 15 : Z < 0.4 ? 120 : step;
  const ticks: number[] = [];
  for (let m = h0 * 60; m <= h1 * 60; m += step) ticks.push(m);

  const rules = ticks.map((m) => <View key={m} pointerEvents="none" style={[st.rule, { top: top(m), borderTopColor: c.line, opacity: m % 60 === 0 ? 1 : m % 15 === 0 ? 0.6 : 0.3 }]} />);

  // Empty space in a column is a button: tap to add an item starting there.
  const snap = Z >= 4 ? 5 : 15;
  const tapLayer = (kind: Kind) => (
    <Pressable
      ref={(r) => {
        layers.current[kind] = r;
      }}
      accessibilityRole="button"
      accessibilityLabel={`${kind === 'plan' ? '계획' : kind === 'act' ? '실제' : '폰'} 추가`}
      onPress={(e) => {
        // Measure the column on tap: locationY is not reliable everywhere, pageY minus the column's top is.
        const pageY = e.nativeEvent.pageY;
        layers.current[kind]?.measure((_x, _y, _w, _h, _px, py) => {
          const m = h0 * 60 + (pageY - py) / Z;
          if (Number.isFinite(m)) onAdd?.(kind, Math.max(h0 * 60, Math.floor(m / snap) * snap));
        });
      }}
      style={({ pressed }) => [StyleSheet.absoluteFill, { backgroundColor: pressed ? c.soft : 'transparent' }]}
    />
  );

  // ---- long-press drag to move ----
  const dragSnap = Z >= 1.6 ? 5 : 15;
  /** Where the dragged item would land: same length, start snapped to the grid. */
  function dragTo(d: { x: Item; dy: number }) {
    const len = d.x.e - d.x.s;
    const s = Math.min(48 * 60 - len, Math.max(0, Math.round((d.x.s + d.dy / Z) / dragSnap) * dragSnap));
    return { s, e: s + len };
  }
  function startDrag(kind: Kind, x: Item, pageY: number) {
    setDrag({ kind, x, y0: pageY, dy: 0 });
    onDragging?.(true);
  }
  function moveDrag(pageY: number) {
    const d = dragRef.current;
    if (d) setDrag({ ...d, dy: pageY - d.y0 });
  }
  function endDrag(commit: boolean) {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    onDragging?.(false);
    const to = dragTo(d);
    if (commit && to.s !== d.x.s) onMove?.(d.kind, d.x, to.s, to.e);
  }
  // Touch events reach this row whichever item holds the touch. A browser also needs pointer events
  // for a mouse; its touch pointers are left to the touch events, which keep coming after the
  // browser cancels the pointer for its own panning.
  type Ev = { nativeEvent: { pageY: number; pointerType?: string } };
  const touch = {
    onTouchMove: (e: { nativeEvent: { touches: ArrayLike<{ pageY: number }> } }) => e.nativeEvent.touches.length === 1 && moveDrag(e.nativeEvent.touches[0].pageY),
    onTouchEnd: () => endDrag(true),
    onTouchCancel: () => endDrag(false),
  };
  const dragHandlers =
    Platform.OS === 'web'
      ? {
          ...touch,
          onPointerMove: (e: Ev) => e.nativeEvent.pointerType === 'mouse' && moveDrag(e.nativeEvent.pageY),
          onPointerUp: (e: Ev) => e.nativeEvent.pointerType === 'mouse' && endDrag(true),
        }
      : touch;

  const column = (kind: 'plan' | 'act') => (
    <View style={[st.col, { borderLeftColor: c.line, height }]}>
      {tapLayer(kind)}
      {rules}
      {lanes(day[kind], minLen).map(({ x, lane, lanes: n }) => {
        const h = Math.max(MIN_BOX, (x.e - x.s) * Z) - 2;
        const ps = kind === 'plan' ? plans.find((p) => p.id === x.id) : undefined;
        const col = itemColors(c, x.color);
        const look =
          kind === 'plan'
            ? { backgroundColor: col.tint, borderColor: col.solid, borderWidth: 1.5, borderStyle: ps?.st === 'miss' ? ('dashed' as const) : ('solid' as const), opacity: ps?.st === 'miss' ? 0.6 : 1 }
            : x.move
              ? { backgroundColor: 'transparent', borderLeftWidth: 2, borderColor: col.solid, borderStyle: 'dashed' as const }
              : { backgroundColor: col.solid };
        const ink = kind === 'act' && !x.move ? col.onSolid : kind === 'act' ? col.solid : c.ink;
        const moving = drag?.x.id === x.id ? dragTo(drag) : null;
        const sub = [moving ? `${fm(moving.s)}–${fm(moving.e)}` : `${fm(x.s)}–${fm(x.e)}`, x.place && !x.move ? `@${x.place}` : ''].filter(Boolean).join(' ');
        return (
          <Pressable
            key={x.id}
            accessibilityRole="button"
            accessibilityLabel={`${x.t} ${sub}`}
            accessibilityHint="길게 누르고 끌면 시간을 옮겨요"
            delayLongPress={350}
            onPress={() => onPress(kind, x)}
            onLongPress={(e) => startDrag(kind, x, e.nativeEvent.pageY)}
            style={[st.item, look, { top: top(moving ? moving.s : x.s) + 1, height: h, left: `${(lane * 100) / n}%`, width: `${100 / n}%` }, moving && [st.lifted, { borderColor: c.ink }]]}
          >
            <Text numberOfLines={1} style={[st.title, { color: ink, textDecorationLine: ps?.st === 'miss' ? 'line-through' : 'none', paddingRight: ps && ps.st !== 'wait' ? 18 : 0 }]}>
              {x.t}
            </Text>
            {(h > 38 || moving) && (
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

  // Phone: nearby sessions share one box, drawn as small app tiles.
  const TILE = 30;
  const phone = (
    <View style={[st.col, { borderLeftColor: c.line, height }]}>
      {tapLayer('phone')}
      {rules}
      {phoneBlocks(day.phone, Z >= 2.5 ? 0 : 12 / Z, minLen).map((b) => {
        const h = Math.max(MIN_BOX, (b.e - b.s) * Z) - 2;
        const rows = Math.max(1, Math.floor((h - 4) / (TILE + 3)));
        const fit = rows * 2;
        const shown = b.apps.length > fit ? b.apps.slice(0, fit - 1) : b.apps;
        const rest = b.apps.length - shown.length;
        const maxMin = b.apps[0]?.min || 1;
        const label = b.apps.map((a) => `${a.app} ${dur(a.min)}`).join(', ');
        const moving = drag?.x.id === b.items[0].id ? dragTo(drag) : null;
        return (
          <Pressable
            key={b.items[0].id}
            accessibilityRole="button"
            accessibilityLabel={`${fm(b.s)}–${fm(b.e)} 폰 사용: ${label}`}
            onPress={() => (b.items.length === 1 ? onPress('phone', b.items[0]) : setBlock(b))}
            delayLongPress={350}
            onLongPress={(e) => (b.items.length === 1 ? startDrag('phone', b.items[0], e.nativeEvent.pageY) : setBlock(b))}
            style={[st.block, { top: top(moving ? moving.s : b.s) + 1, height: h, backgroundColor: c.phTint, borderLeftColor: c.ph }, moving && [st.lifted, { borderColor: c.ink }]]}
          >
            {b.apps.length === 1 ? (
              <>
                <Text numberOfLines={1} style={[st.title, { color: c.ink }]}>
                  {b.apps[0].app}
                </Text>
                {h > 38 && (
                  <Text numberOfLines={1} style={[st.sub, { color: c.ink }]}>
                    {moving ? `${fm(moving.s)}–${fm(moving.e)}` : `${fm(b.s)}–${fm(b.e)}`} · {short(b.apps[0].min)}
                  </Text>
                )}
              </>
            ) : h < TILE + 4 ? (
              <Text numberOfLines={1} style={[st.tiny, { color: c.ink }]}>
                {b.apps[0].app}
                {b.apps.length > 1 ? ` +${b.apps.length - 1}` : ''}
              </Text>
            ) : (
              <View style={st.tiles}>
                {shown.map((a) => (
                  <AppTile key={a.app} a={a} share={a.min / maxMin} c={c} size={TILE} />
                ))}
                {rest > 0 && (
                  <View style={[st.tile, { height: TILE, backgroundColor: c.bg }]}>
                    <Text style={[st.tileMin, { color: c.mute }]}>+{rest}</Text>
                  </View>
                )}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  const zoomBtn = (label: string, dir: 1 | -1, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={() => {
        const next = dir > 0 ? STEPS.find((s) => s > userZ + 0.01) : [...STEPS].reverse().find((s) => s < userZ - 0.01);
        if (next) apply(next, null);
      }}
      style={({ pressed }) => [st.zoomBtn, { borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: c.ink, fontSize: 18, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={[st.sheet, { borderColor: c.line }]}>
        <View style={[st.heads, { borderBottomColor: c.line, backgroundColor: c.bg }]}>
          <View style={{ width: GUTTER }} />
          <Head label="계획" swatch={{ borderWidth: 1.5, borderColor: c.co, backgroundColor: c.coTint }} color={c.ink} flex={1} />
          <Head label="실제" swatch={{ backgroundColor: c.co }} color={c.ink} flex={1} />
          {showPhone && <Head label="폰" swatch={{ backgroundColor: c.ph }} color={c.ink} flex={0.8} />}
        </View>
        <View style={[st.zoomBar, { borderBottomColor: c.line }]}>
          <Text style={{ color: c.mute, fontSize: 12, flex: 1 }}>{fitHeight ? '하루 전체 보기 · 달력을 접으면 원래 크기로' : '빈 곳 눌러 추가 · 꾹 눌러 끌면 이동'}</Text>
          {!fitHeight && zoomBtn('−', -1, '축소')}
          {!fitHeight && zoomBtn('+', 1, '확대')}
        </View>
        <Gesture gesture={pinch}>
          <View
            style={{ flexDirection: 'row', height }}
            onLayout={(e) => {
              bodyY.current = e.nativeEvent.layout.y;
              autoScroll();
            }}
            {...dragHandlers}
          >
            <View style={{ width: GUTTER }}>
              {ticks
                .filter((m) => m % labelStep === 0)
                .map((m) => {
                  const hour = m % 60 === 0;
                  return (
                    <Text key={m} style={[st.hour, { top: top(m) - (m === h0 * 60 ? 0 : 8), color: c.mute, fontSize: hour ? 12 : 10, fontWeight: hour ? '600' : '400' }]}>
                      {hour ? (m === 1440 ? '24' : pad(Math.floor(m / 60) % 24)) : `:${pad(m % 60)}`}
                    </Text>
                  );
                })}
            </View>
            <View style={{ flex: 1 }}>{column('plan')}</View>
            <View style={{ flex: 1 }}>{column('act')}</View>
            {showPhone && <View style={{ flex: 0.8 }}>{phone}</View>}
            {now > h0 * 60 && now < h1 * 60 && <View pointerEvents="none" style={[st.now, { top: top(now), left: GUTTER, backgroundColor: c.ph }]} />}
          </View>
        </Gesture>
      </View>

      <BlockSheet
        block={block}
        c={c}
        onClose={() => setBlock(null)}
        onPick={(x) => {
          setBlock(null);
          onPress('phone', x);
        }}
        onDelete={(items) => {
          setBlock(null);
          onDelete?.('phone', items);
        }}
      />
    </View>
  );
}

function AppTile({ a, share, c, size }: { a: AppUse; share: number; c: Theme; size: number }) {
  return (
    <View style={[st.tile, { height: size, backgroundColor: c.bg, borderColor: c.ph, borderWidth: share > 0.5 ? 1.5 : StyleSheet.hairlineWidth }]}>
      <Text numberOfLines={1} style={[st.tileName, { color: c.ink }]}>
        {a.app}
      </Text>
      <Text numberOfLines={1} style={[st.tileMin, { color: c.ph }]}>
        {short(a.min)}
      </Text>
    </View>
  );
}

/** Fits a 30-point tile: 62분 rather than 1시간 2분. */
const short = (m: number) => `${Math.round(m)}분`;

/** The day's phone use per app, one square each, most used first. */
export function UsageGrid({ phone }: { phone: Item[] }) {
  const c = useTheme();
  const totals = appTotals(phone);
  if (!totals.length) return null;
  const sum = totals.reduce((n, a) => n + a.min, 0);
  const max = totals[0].min || 1;
  return (
    <View style={[st.sheet, { borderColor: c.line, padding: 14 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
        <Text style={{ color: c.ink, fontSize: 16, fontWeight: '800' }}>앱별 사용량</Text>
        <Text style={{ color: c.mute, fontSize: 13 }}>
          총 {dur(sum)} · 앱 {totals.length}개
        </Text>
      </View>
      <View style={st.grid}>
        {totals.map((a) => (
          <View key={a.app} accessibilityLabel={`${a.app} ${dur(a.min)}, ${a.count}번`} style={[st.square, { borderColor: c.line, backgroundColor: c.bg }]}>
            <Text numberOfLines={1} style={{ color: c.ink, fontSize: 13, fontWeight: '700' }}>
              {a.app}
            </Text>
            <Text style={{ color: c.ph, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{dur(a.min)}</Text>
            <Text style={{ color: c.mute, fontSize: 11 }}>
              {a.count}번 · {sum ? Math.round((a.min / sum) * 100) : 0}%
            </Text>
            <View style={[st.squareBar, { backgroundColor: c.soft }]}>
              <View style={{ width: `${Math.max(4, Math.round((a.min / max) * 100))}%`, height: '100%', backgroundColor: c.ph, borderRadius: 2 }} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** What is inside one phone box: app totals, then each session, tappable to edit. */
function BlockSheet({ block, c, onClose, onPick, onDelete }: { block: PhoneBlock | null; c: Theme; onClose: () => void; onPick: (x: Item) => void; onDelete: (items: Item[]) => void }) {
  if (!block) return null;
  const sorted = [...block.items].sort((a, b) => a.s - b.s);
  return (
    <BottomSheet onClose={onClose}>
      <Text style={{ color: c.ink, fontSize: 20, fontWeight: '800' }}>
        {fm(block.s)}–{fm(block.e)} 폰 사용
      </Text>
      <View style={[st.chips, { marginVertical: 12 }]}>
        {block.apps.map((a) => (
          <View key={a.app} style={[st.chip, { borderColor: c.ph }]}>
            <Text style={{ color: c.ink, fontWeight: '700' }}>{a.app}</Text>
            <Text style={{ color: c.ph, fontWeight: '800' }}>{dur(a.min)}</Text>
          </View>
        ))}
      </View>
      <ScrollView style={{ maxHeight: 300 }}>
        {sorted.map((x) => (
          <Pressable key={x.id} accessibilityRole="button" onPress={() => onPick(x)} style={({ pressed }) => [st.row, { borderBottomColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
            <Text style={{ color: c.mute, width: 104, fontVariant: ['tabular-nums'] }}>
              {fm(x.s)}–{fm(x.e)}
            </Text>
            <Text numberOfLines={1} style={{ color: c.ink, flex: 1, fontWeight: '600' }}>
              {x.t}
            </Text>
            <Text style={{ color: c.mute }}>{dur(x.e - x.s)} ›</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <Text style={{ color: c.mute, fontSize: 12, flex: 1 }}>누르면 고치거나 지울 수 있어요</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => onDelete(sorted)}
          style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: c.ph, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={{ color: '#fff', fontWeight: '700' }}>모두 삭제 ({sorted.length})</Text>
        </Pressable>
      </View>
    </BottomSheet>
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
  sheet: {},
  heads: { flexDirection: 'row', borderBottomWidth: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 6 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  headText: { fontSize: 14, fontWeight: '700' },
  zoomBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  zoomBtn: { width: 44, height: 36, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  hour: { position: 'absolute', left: 0, right: 4, textAlign: 'right', fontVariant: ['tabular-nums'] },
  col: { borderLeftWidth: 1, position: 'relative' },
  rule: { position: 'absolute', left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  item: { position: 'absolute', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', marginHorizontal: 2 },
  title: { fontSize: 12, fontWeight: '700' },
  sub: { fontSize: 11, opacity: 0.85 },
  mark: { position: 'absolute', top: 3, right: 3, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  markText: { fontSize: 11, fontWeight: '800' },
  now: { position: 'absolute', right: 0, height: 2 },
  lifted: { zIndex: 10, elevation: 6, borderWidth: 2, opacity: 0.92, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  block: { position: 'absolute', left: 2, right: 2, borderRadius: 7, borderLeftWidth: 3, padding: 3, overflow: 'hidden' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { width: '48%', borderRadius: 5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 1 },
  tileName: { fontSize: 8, fontWeight: '600' },
  tileMin: { fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tiny: { fontSize: 10, fontWeight: '700', paddingHorizontal: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  square: { width: '31.5%', aspectRatio: 1, borderWidth: 1, borderRadius: 10, padding: 8, justifyContent: 'space-between' },
  squareBar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  chip: { flexDirection: 'row', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
});
