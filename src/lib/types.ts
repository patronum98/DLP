/** Times are minutes from local midnight of the day the item belongs to (may exceed 1440 for after midnight). */
export type Item = {
  id: string;
  s: number;
  e: number;
  t: string;
  place: string;
  tr: string;
  /** Filled in by location or screen-time sync rather than typed. */
  auto?: boolean;
  /** A movement between two places, recorded from location. */
  move?: boolean;
  /** Colour picked in the item sheet (#RRGGBB); none means the app's own blue. */
  color?: string;
  /** Plans only: minutes before the start to be alerted; -1 is none; absent follows the setting. */
  alarm?: number;
  /** Imported from the phone's calendar: that calendar's name. */
  cal?: string;
};

export type Kind = 'plan' | 'act' | 'phone';
export type Check = 'done' | 'part' | 'miss';

export type Portrait = {
  title: string;
  line: string;
  about: string;
  weather: 'sunny' | 'cloudy' | 'rain' | 'snow' | 'night' | 'sunset';
  palette: string[];
  symbol: string;
  mood: string;
};

export type Day = {
  plan: Item[];
  act: Item[];
  phone: Item[];
  memo: string;
  diary: string;
  checks: Record<string, Check>;
  /** Auto items the person deleted, so a re-sync does not bring them back. */
  dismissed: string[];
  /** Edits the person made to auto items, keyed by the auto item's id. */
  overrides: Record<string, Partial<Item>>;
  aiEval?: string;
  portrait?: Portrait;
};

export const emptyDay = (): Day => ({ plan: [], act: [], phone: [], memo: '', diary: '', checks: {}, dismissed: [], overrides: {} });

export const NAME: Record<Kind, string> = { plan: '계획', act: '실제', phone: '폰' };
