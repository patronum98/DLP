import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import type { Portrait } from '../lib/types';
import { useTheme } from './theme';

const WEATHER: Record<Portrait['weather'], [string, string, string]> = {
  sunny: ['#4f8dff', '#bfe0ff', '#3d6b4f'],
  cloudy: ['#8a97ad', '#d9dee7', '#56606e'],
  rain: ['#4b5668', '#8f9aab', '#38404c'],
  snow: ['#a9bdd6', '#eef3f9', '#dfe6ee'],
  night: ['#0d1433', '#2a3570', '#141a30'],
  sunset: ['#ff7a59', '#ffd08a', '#5a3a52'],
};

/** Seeded so the same card always draws the same sky. */
function rng(seedText: string) {
  let seed = [...seedText].reduce((s, ch) => s + ch.charCodeAt(0), 7) || 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function Symbol({ name, accent }: { name: string; accent: string }) {
  const w = '#fff';
  switch (name) {
    case 'book':
      return (
        <>
          <Path d="M-34 -24h30a6 6 0 0 1 4 2 6 6 0 0 1 4-2h30v46H4a6 6 0 0 0-4 2 6 6 0 0 0-4-2h-30z" fill={w} />
          <Path d="M0 -22v46" stroke="#0003" strokeWidth={2} />
        </>
      );
    case 'cup':
      return (
        <>
          <Path d="M-26 -18h44v26a22 22 0 0 1-44 0z" fill={w} />
          <Path d="M18 -10a12 12 0 0 1 0 22" fill="none" stroke={w} strokeWidth={6} />
          <Path d="M-12 -32q4 -6 0 -12M2 -32q4 -6 0 -12" stroke={w} strokeWidth={3} fill="none" />
        </>
      );
    case 'dumbbell':
      return (
        <>
          <Rect x={-30} y={-4} width={60} height={8} rx={3} fill={w} />
          <Rect x={-42} y={-20} width={12} height={40} rx={4} fill={w} />
          <Rect x={30} y={-20} width={12} height={40} rx={4} fill={w} />
        </>
      );
    case 'heart':
      return <Path d="M0 26C-40 0-30-34 0-16 30-34 40 0 0 26z" fill={w} />;
    case 'phone':
      return (
        <>
          <Rect x={-20} y={-34} width={40} height={68} rx={8} fill={w} />
          <Rect x={-14} y={-26} width={28} height={48} rx={3} fill={accent} />
        </>
      );
    case 'shoe':
      return <Path d="M-36 14v-24l20 2 10 10 30 4q10 2 10 10v4z" fill={w} />;
    case 'pen':
      return (
        <>
          <Path d="M-30 28l8-22 40-40 14 14-40 40z" fill={w} />
          <Path d="M-30 28l8-22 14 14z" fill="#0003" />
        </>
      );
    case 'moon':
      return <Path d="M10-30a32 32 0 1 0 20 54 26 26 0 1 1-20-54z" fill={w} />;
    case 'leaf':
      return (
        <>
          <Path d="M-30 26C-30-10 0-30 32-30 32 6 10 26-30 26z" fill={w} />
          <Path d="M-30 26L20-20" stroke="#0003" strokeWidth={2} />
        </>
      );
    default:
      return <Path d="M0-34l10 22 24 2-18 16 6 24L0 18l-22 12 6-24-18-16 24-2z" fill={w} />;
  }
}

export function PortraitCard({ p }: { p: Portrait }) {
  const c = useTheme();
  const col = [0, 1, 2].map((i) => p.palette[i] || WEATHER[p.weather][i]);
  const r = rng(p.title);
  const sky: React.ReactNode[] = [];
  if (p.weather === 'night') {
    for (let i = 0; i < 40; i++) sky.push(<Circle key={`s${i}`} cx={r() * 400} cy={r() * 120} r={r() * 1.4 + 0.4} fill="#fff" opacity={0.4 + r() * 0.6} />);
    sky.push(<Circle key="m1" cx={320} cy={52} r={24} fill="#fff6d6" />, <Circle key="m2" cx={330} cy={46} r={22} fill={col[0]} />);
  } else if (p.weather === 'sunny' || p.weather === 'sunset') {
    const y = p.weather === 'sunset' ? 120 : 58;
    sky.push(<Circle key="sun" cx={315} cy={y} r={30} fill="#fff3b0" />, <Circle key="glow" cx={315} cy={y} r={44} fill="#fff3b0" opacity={0.3} />);
  }
  if (p.weather === 'cloudy' || p.weather === 'rain' || p.weather === 'snow') {
    for (let i = 0; i < 4; i++) {
      const x = r() * 340;
      const y = 20 + r() * 60;
      sky.push(
        <G key={`c${i}`} opacity={0.7 + r() * 0.3}>
          <Ellipse cx={x + 30} cy={y + 20} rx={30} ry={14} fill="#fff" />
          <Ellipse cx={x + 52} cy={y + 12} rx={22} ry={14} fill="#fff" />
          <Ellipse cx={x + 12} cy={y + 14} rx={14} ry={10} fill="#fff" />
        </G>,
      );
    }
  }
  if (p.weather === 'rain')
    for (let i = 0; i < 60; i++) {
      const x = r() * 400;
      const y = r() * 200;
      sky.push(<Line key={`r${i}`} x1={x} y1={y} x2={x - 4} y2={y + 12} stroke="#dfe7f5" strokeWidth={1.4} opacity={0.7} />);
    }
  if (p.weather === 'snow') for (let i = 0; i < 70; i++) sky.push(<Circle key={`f${i}`} cx={r() * 400} cy={r() * 210} r={1 + r() * 2} fill="#fff" />);

  return (
    <View style={[st.card, { borderColor: c.line }]}>
      <Svg width="100%" height={200} viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="sk" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={col[0]} />
            <Stop offset="1" stopColor={col[1]} />
          </LinearGradient>
        </Defs>
        <Rect width={400} height={220} fill="url(#sk)" />
        {sky}
        <Path d="M0 170Q100 130 200 156T400 150V220H0z" fill={col[2]} opacity={0.55} />
        <Path d="M0 190Q120 160 240 182T400 178V220H0z" fill={col[2]} />
        <Ellipse cx={200} cy={186} rx={44} ry={7} fill="#0003" />
        <G transform="translate(200 138)">
          <Circle r={50} fill={col[2]} opacity={0.35} />
          <Symbol name={p.symbol} accent={col[1]} />
        </G>
      </Svg>
      <View style={{ padding: 14 }}>
        <Text style={[st.title, { color: c.ink }]}>{p.title}</Text>
        <Text style={{ color: c.mute, marginTop: 2 }}>{[p.mood, p.line].filter(Boolean).join(' · ')}</Text>
        <Text style={{ color: c.ink, marginTop: 8, fontSize: 15, lineHeight: 22 }}>{p.about}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden', marginTop: 14 },
  title: { fontSize: 22, fontWeight: '800' },
});
