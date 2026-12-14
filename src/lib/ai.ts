import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

import { NEXT_NAME, PERIOD_NAME, periodBrief, type Aggregate, type Reflection } from './period';
import { stats } from './stats';
import { fm, hm } from './time';
import type { Command } from './parse';
import type { Day, Item, Portrait } from './types';

/**
 * Claude features go through the app's own relay server, which holds the API key; the app never has
 * one (a key inside an app can be pulled out of it). Set the server's address at build time with
 * EXPO_PUBLIC_AI_URL; without it the AI buttons are hidden and the rest of the app works as usual.
 */
const MODEL = 'claude-opus-5-5';
const AI_URL = process.env.EXPO_PUBLIC_AI_URL ?? '';
export const aiReady = !!AI_URL;

/** Earlier versions kept a person's own key on the phone: remove it. */
const OLD_KEY = 'anthropic_api_key';
export const forgetOldKey = () => SecureStore.deleteItemAsync(OLD_KEY).catch(() => {});

async function client() {
  if (!AI_URL) throw new Error('AI 기능은 아직 준비 중이에요.');
  // The relay adds the key; the placeholder only satisfies the SDK.
  return new Anthropic({ baseURL: AI_URL, apiKey: 'relay', dangerouslyAllowBrowser: true });
}

/** Common request options: refusal fallbacks on by default, as recommended for this model. */
const base = () => ({
  model: MODEL,
  betas: ['server-side-fallback-2026-07-01' as const],
  fallbacks: 'default' as const,
});

function brief(day: Day, date: string) {
  const S = stats(day, date);
  const list = (l: Item[]) => l.map((x) => `${fm(x.s)}-${fm(x.e)} ${x.t}${x.place ? ` @${x.place}` : ''}${x.tr ? ` (${x.tr})` : ''}`).join('\n') || '(없음)';
  const label = { done: '지킴', part: '일부', miss: '놓침', wait: '아직' };
  return [
    `날짜: ${date}`,
    `[계획]\n${S.plans.map((p) => `${fm(p.s)}-${fm(p.e)} ${p.t} → ${label[p.st]}`).join('\n') || '(없음)'}`,
    `[실제 (위치 기록 포함)]\n${list(day.act)}`,
    `[폰 사용]\n${list(day.phone)}`,
    `[요약] 계획 이행률 ${S.rate == null ? '-' : `${Math.round(S.rate * 100)}%`}, 계획 밖 활동 ${S.unplannedMin}분, 폰 ${S.phoneMin}분, 이동 ${S.moveMin}분, 점수 ${S.score ?? '-'}`,
    `[메모]\n${day.memo || '(없음)'}`,
    `[일기]\n${day.diary || '(없음)'}`,
  ].join('\n\n');
}

function check<T extends { stop_reason: string | null }>(r: T) {
  if (r.stop_reason === 'refusal') throw new Error('Claude가 이 요청에 답하지 않았어요.');
  return r;
}

export async function evaluate(day: Day, date: string): Promise<string> {
  const c = await client();
  const r = check(
    await c.beta.messages.create({
      ...base(),
      max_tokens: 4000,
      output_config: { effort: 'medium' },
      system: '당신은 따뜻하지만 솔직한 시간 관리 코치입니다. 한국어 평문으로만 답하고 마크다운 기호는 쓰지 않습니다.',
      messages: [
        {
          role: 'user',
          content: `아래 하루 기록(계획 vs 실제, 위치·이동, 폰 사용, 메모와 일기)을 보고 평가해 주세요.\n형식:\n한 줄 총평\n\n잘한 점: 2가지\n아쉬운 점: 2가지 (구체적인 시간과 활동을 짚어서)\n내일 해볼 것: 3가지 (바로 실행할 수 있게)\n\n${brief(day, date)}`,
        },
      ],
    }),
  );
  return r.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('')
    .trim();
}

/** Feedback on a whole week, month or year: patterns across days rather than one day's details. */
export async function evaluatePeriod(A: Aggregate, r: Reflection): Promise<string> {
  const c = await client();
  const next = NEXT_NAME[A.range.kind];
  const res = check(
    await c.beta.messages.create({
      ...base(),
      max_tokens: 4000,
      output_config: { effort: 'medium' },
      system: '당신은 따뜻하지만 솔직한 시간 관리 코치입니다. 한국어 평문으로만 답하고 마크다운 기호는 쓰지 않습니다.',
      messages: [
        {
          role: 'user',
          content: `아래는 한 사람의 ${PERIOD_NAME[A.range.kind]} 기록 요약과 본인이 쓴 회고입니다. 하루하루가 아니라 기간 전체의 흐름과 반복되는 패턴(요일, 자주 놓치는 계획, 시간을 빼앗는 것)을 짚어 피드백해 주세요. 본인 회고가 있으면 그 내용에 답해 주세요.\n형식:\n한 줄 총평\n\n잘한 점: 3가지\n아쉬운 점: 3가지 (근거가 되는 날짜나 숫자와 함께)\n${next} 해볼 것: 3가지 (바로 실행할 수 있게)\n\n${periodBrief(A, r)}`,
        },
      ],
    }),
  );
  return res.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('')
    .trim();
}

const SYMBOLS = ['book', 'cup', 'dumbbell', 'heart', 'star', 'phone', 'shoe', 'pen', 'moon', 'leaf'] as const;

const PortraitSchema = z.object({
  title: z.string().describe('오늘의 이 사람을 부르는 별명, 10자 안팎'),
  line: z.string().describe('그림을 설명하는 한 문장'),
  about: z.string().describe('기록과 일기를 근거로 오늘을 해석한 3~4문장. 칭찬과 솔직한 관찰을 섞어서'),
  weather: z.enum(['sunny', 'cloudy', 'rain', 'snow', 'night', 'sunset']),
  palette: z.array(z.string().describe('#RRGGBB')).describe('하늘 위, 하늘 아래, 땅 색 3개'),
  symbol: z.enum(SYMBOLS),
  mood: z.string().describe('한 단어'),
});

export async function portrait(day: Day, date: string): Promise<Portrait> {
  const c = await client();
  const r = check(
    await c.beta.messages.parse({
      ...base(),
      max_tokens: 4000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(PortraitSchema) },
      messages: [{ role: 'user', content: `아래 하루 기록과 일기를 읽고, 오늘의 이 사람을 한 장의 그림 카드로 표현해 주세요.\n\n${brief(day, date)}` }],
    }),
  );
  const p = r.parsed_output;
  if (!p) throw new Error('그림 정보를 읽지 못했어요.');
  const hex = (s: string) => (/^#[0-9a-f]{6}$/i.test(s) ? s : '');
  return { ...p, palette: p.palette.slice(0, 3).map(hex) };
}

const ParseSchema = z.object({
  understood: z.boolean(),
  kind: z.enum(['plan', 'act', 'phone']),
  start: z.string().describe('HH:MM, 24시간제'),
  end: z.string().describe('HH:MM, 24시간제'),
  title: z.string(),
  place: z.string(),
  transport: z.string(),
});

/** For lines the rule-based parser could not read ("점심 먹고 한 시간 산책"). */
export async function parseWithClaude(text: string): Promise<Command | null> {
  const c = await client();
  const r = check(
    await c.beta.messages.parse({
      ...base(),
      max_tokens: 2000,
      output_config: { effort: 'low', format: betaZodOutputFormat(ParseSchema) },
      messages: [
        {
          role: 'user',
          content: `다음 한국어 문장을 하루 일정 한 건으로 해석하세요. kind: 계획이면 plan, 이미 한 일이면 act, 휴대폰 앱 사용이면 phone. 시각이 1~6시처럼 모호하면 오후로 보세요. 끝 시각이 없으면 1시간(폰은 30분) 뒤로. 해석할 수 없으면 understood=false.\n문장: ${text}`,
        },
      ],
    }),
  );
  const v = r.parsed_output;
  if (!v?.understood || !/^\d{1,2}:\d{2}$/.test(v.start)) return null;
  const s = hm(v.start);
  let e = /^\d{1,2}:\d{2}$/.test(v.end) ? hm(v.end) : s + 60;
  if (e <= s) e += 24 * 60;
  return { kind: v.kind, op: 'add', off: 0, explicitKind: true, s, e, t: v.title.slice(0, 40), place: v.place.slice(0, 30), tr: v.transport.slice(0, 12) };
}
