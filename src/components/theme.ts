import { useColorScheme } from 'react-native';

const light = {
  bg: '#ffffff',
  ink: '#15161a',
  mute: '#686c76',
  line: '#e5e6ea',
  soft: '#f4f5f8',
  co: '#2a44e8',
  coInk: '#ffffff',
  coTint: '#eef0ff',
  band: '#2a44e8',
  ph: '#ff5a3c',
  phTint: '#ffe6e0',
  amb: '#c98a00',
};

const dark: typeof light = {
  bg: '#111318',
  ink: '#eceef2',
  mute: '#9ba1ac',
  line: '#262a33',
  soft: '#1a1d24',
  co: '#7f8eff',
  coInk: '#0d1030',
  coTint: '#1c2152',
  band: '#1a2696',
  ph: '#ff7d62',
  phTint: '#3a1c17',
  amb: '#f2b632',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
