import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import UsageStats from '../../modules/usage-stats';
import { askCalendar, phoneCalendars, saveCal } from '../lib/calendar';
import { startTracking } from '../lib/location';
import { askPermission } from '../lib/notify';
import { loadSettings, saveSettings } from '../lib/store';
import { BottomSheet } from './BottomSheet';
import { useTheme } from './theme';

const DONE = 'welcome:done';

type Opt = { key: string; icon: string; title: string; what: string; turnOn: () => Promise<string | null> };

/** Connects every calendar the phone shows; 설정 › 캘린더 연동 picks fewer. */
async function connectCalendars() {
  if (!(await askCalendar())) return '캘린더 권한을 허용하지 않았어요. 나중에 설정에서 켤 수 있어요.';
  await saveCal({ ids: (await phoneCalendars()).map((c) => c.id) });
  return null;
}

const OPTIONS: Opt[] = [
  {
    key: 'alert',
    icon: '🔔',
    title: '일정 알림 · 리마인드',
    what: '일정 시작 전, 할 일 시간에 알려 줘요.',
    turnOn: async () => ((await askPermission()) ? null : '알림을 허용하지 않았어요. 나중에 설정에서 켤 수 있어요.'),
  },
  { key: 'cal', icon: '📅', title: '구글 · 삼성 캘린더 가져오기', what: '휴대폰 캘린더의 일정을 계획에 함께 보여 줘요.', turnOn: connectCalendars },
  {
    key: 'loc',
    icon: '📍',
    title: '동선 자동 기록',
    what: '머문 곳과 이동을 실제 칸에 자동으로 적어요. 위치 "항상 허용"이 필요해요.',
    turnOn: async () => {
      const why = await startTracking();
      if (!why) await saveSettings({ ...(await loadSettings()), locationOn: true });
      return why;
    },
  },
  ...(Platform.OS === 'android' && UsageStats
    ? [
        {
          key: 'usage',
          icon: '📱',
          title: '폰 사용 시간 기록',
          what: '"사용 정보 접근"에서 이 앱을 허용하면 앱별 사용 시간이 피드백에 나와요.',
          turnOn: async () => {
            UsageStats?.openSettings();
            return null;
          },
        },
      ]
    : []),
];

/**
 * First launch: the app works without any permission (basic mode). Each extra that needs one is
 * offered here and asks only when the person taps it.
 */
export function Welcome() {
  const c = useTheme();
  const [show, setShow] = useState(false);
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState('');
  useEffect(() => {
    AsyncStorage.getItem(DONE).then(
      (v) => !v && setShow(true),
      () => {},
    );
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    AsyncStorage.setItem(DONE, '1').catch(() => {});
  };
  return (
    <BottomSheet onClose={close}>
      <Text style={[st.h, { color: c.ink }]}>권한 없이 바로 쓸 수 있어요</Text>
      <Text style={[st.p, { color: c.mute }]}>계획하기, 할 일, 오늘 기록, 피드백은 아무 권한 없이 모두 돼요(기본 모드). 아래는 원할 때만 켜세요. 나중에 설정에서 언제든 바꿀 수 있어요.</Text>
      {OPTIONS.map((o) => (
        <View key={o.key} style={[st.row, { borderTopColor: c.line }]}>
          <Text style={st.icon}>{o.icon}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.ink, fontWeight: '700', fontSize: 15 }}>{o.title}</Text>
            <Text style={{ color: c.mute, fontSize: 13, marginTop: 2 }}>{o.what}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${o.title} ${on[o.key] ? '켜짐' : '켜기'}`}
            disabled={on[o.key]}
            onPress={async () => {
              setMsg('');
              const why = await o.turnOn().catch(() => '켜지 못했어요. 설정에서 다시 해 보세요.');
              if (why) setMsg(why);
              else setOn((x) => ({ ...x, [o.key]: true }));
            }}
            style={({ pressed }) => [st.btn, { borderColor: on[o.key] ? c.line : c.co, opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={{ color: on[o.key] ? c.mute : c.co, fontWeight: '800' }}>{on[o.key] ? '켜짐 ✓' : '켜기'}</Text>
          </Pressable>
        </View>
      ))}
      {!!msg && <Text style={{ color: c.ph, marginTop: 8 }}>{msg}</Text>}
      <Pressable accessibilityRole="button" onPress={close} style={({ pressed }) => [st.go, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={{ color: c.coInk, fontWeight: '800', fontSize: 16 }}>시작하기</Text>
      </Pressable>
    </BottomSheet>
  );
}

const st = StyleSheet.create({
  h: { fontSize: 21, fontWeight: '800' },
  p: { fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  icon: { fontSize: 22, width: 28, textAlign: 'center' },
  btn: { borderWidth: 1.5, borderRadius: 18, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  go: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
});
