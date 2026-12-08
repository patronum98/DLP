import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import UsageStats from '../../modules/usage-stats';
import { MenuButton } from '../components/AppMenu';
import { useTheme } from '../components/theme';
import { getApiKey, setApiKey } from '../lib/ai';
import { currentPosition, isTracking, startTracking, stopTracking } from '../lib/location';
import { loadSettings, saveSettings, type SavedPlace } from '../lib/store';
import { uid } from '../lib/time';

export default function SettingsScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [tracking, setTracking] = useState(false);
  const [usage, setUsage] = useState<boolean | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [key, setKey] = useState('');
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [placeName, setPlaceName] = useState('');
  const [msg, setMsg] = useState('');

  const refresh = useCallback(() => {
    isTracking().then(setTracking);
    setUsage(UsageStats ? UsageStats.hasPermission() : null);
    getApiKey().then((k) => setHasKey(!!k));
    loadSettings().then((s) => setPlaces(s.places));
  }, []);
  // Coming back from system settings re-checks what was granted.
  useFocusEffect(refresh);

  const toggleLocation = async (on: boolean) => {
    setMsg('');
    if (on) {
      const why = await startTracking();
      if (why) setMsg(why);
    } else await stopTracking();
    const now = await isTracking();
    setTracking(now);
    const s = await loadSettings();
    await saveSettings({ ...s, locationOn: now });
  };

  const addPlace = async () => {
    const name = placeName.trim();
    if (!name) return setMsg('장소 이름을 적어 주세요. 예: 집, 회사');
    try {
      const pos = await currentPosition();
      const s = await loadSettings();
      const next = [...s.places, { id: uid(), name, lat: pos.lat, lon: pos.lon, radius: 150 }];
      await saveSettings({ ...s, places: next });
      setPlaces(next);
      setPlaceName('');
      setMsg(`지금 위치를 "${name}"(으)로 저장했어요.`);
    } catch {
      setMsg('현재 위치를 가져오지 못했어요. 위치 권한을 확인해 주세요.');
    }
  };

  const removePlace = async (id: string) => {
    const s = await loadSettings();
    const next = s.places.filter((p) => p.id !== id);
    await saveSettings({ ...s, places: next });
    setPlaces(next);
  };

  const t = { color: c.ink };
  const m = { color: c.mute };
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32, gap: 18 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[st.h1, t, { flex: 1 }]}>설정</Text>
        <MenuButton />
      </View>
      {!!msg && <Text style={{ color: c.ph, fontWeight: '700' }}>{msg}</Text>}

      <View style={[st.card, { borderColor: c.line }]}>
        <View style={st.row}>
          <View style={{ flex: 1 }}>
            <Text style={[st.h2, t]}>동선 자동 기록</Text>
            <Text style={[st.p, m]}>머문 장소와 이동(도보·자전거·차·지하철 추정)을 실제 칸에 자동으로 넣어요. 위치는 이 폰에만 저장돼요.</Text>
          </View>
          <Switch value={tracking} onValueChange={toggleLocation} trackColor={{ true: c.co }} accessibilityLabel="동선 자동 기록" />
        </View>
        {Platform.OS === 'ios' && <Text style={[st.p, m]}>아이폰은 위치 권한을 "항상"으로 바꿔야 앱을 닫아도 기록돼요.</Text>}
      </View>

      <View style={[st.card, { borderColor: c.line }]}>
        <Text style={[st.h2, t]}>자주 가는 곳</Text>
        <Text style={[st.p, m]}>지금 있는 곳에 이름을 붙이면, 그 근처(150m)에 머문 기록이 이 이름으로 남아요.</Text>
        <View style={[st.row, { marginTop: 10 }]}>
          <TextInput
            value={placeName}
            onChangeText={setPlaceName}
            placeholder="예: 집, 회사, 헬스장"
            placeholderTextColor={c.mute}
            style={[st.input, { borderColor: c.line, color: c.ink, flex: 1 }]}
          />
          <Btn label="지금 위치로 저장" onPress={addPlace} />
        </View>
        {places.map((p) => (
          <View key={p.id} style={[st.row, st.placeRow, { borderTopColor: c.line }]}>
            <Text style={[t, { flex: 1, fontSize: 16 }]}>{p.name}</Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => removePlace(p.id)}>
              <Text style={{ color: c.ph, fontWeight: '700' }}>삭제</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={[st.card, { borderColor: c.line }]}>
        <Text style={[st.h2, t]}>스크린타임 자동 기록</Text>
        {Platform.OS === 'android' && UsageStats ? (
          <>
            <Text style={[st.p, m]}>어떤 앱을 언제 몇 분 썼는지 폰 칸에 자동으로 넣어요. 안드로이드 설정의 "사용 정보 접근"에서 이 앱을 허용해야 해요.</Text>
            <View style={[st.row, { marginTop: 10 }]}>
              <Text style={[t, { flex: 1, fontWeight: '700' }]}>{usage ? '허용됨' : '꺼져 있음'}</Text>
              <Btn label={usage ? '설정 열기' : '허용하러 가기'} onPress={() => UsageStats?.openSettings()} />
            </View>
          </>
        ) : Platform.OS === 'android' ? (
          <Text style={[st.p, m]}>이 빌드에는 스크린타임 모듈이 들어 있지 않아요. Expo Go가 아닌 개발 빌드나 APK로 설치해 주세요.</Text>
        ) : (
          <Text style={[st.p, m]}>
            아이폰은 애플 정책상 다른 앱의 사용 기록을 앱이 읽을 수 없어요. 폰 칸은 입력창에 "폰 10시 유튜브 40분"처럼 직접 적어 주세요. 하루 합계는 아이폰 설정 &gt; 스크린 타임에서 볼 수 있어요.
          </Text>
        )}
      </View>

      <View style={[st.card, { borderColor: c.line }]}>
        <Text style={[st.h2, t]}>Claude 연결</Text>
        <Text style={[st.p, m]}>AI 평가, 오늘의 나 그리기, 어려운 문장 해석에 쓰여요. 키는 휴대폰의 보안 저장소에만 보관돼요. {hasKey ? '지금 키가 저장되어 있어요.' : '아직 키가 없어요.'}</Text>
        <View style={[st.row, { marginTop: 10 }]}>
          <TextInput
            value={key}
            onChangeText={setKey}
            placeholder="sk-ant-…"
            placeholderTextColor={c.mute}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={[st.input, { borderColor: c.line, color: c.ink, flex: 1 }]}
          />
          <Btn
            label={key ? '저장' : hasKey ? '키 지우기' : '저장'}
            onPress={async () => {
              await setApiKey(key.trim());
              setKey('');
              setHasKey(!!key.trim());
              setMsg(key.trim() ? 'API 키를 저장했어요.' : 'API 키를 지웠어요.');
            }}
          />
        </View>
        <Pressable onPress={() => Linking.openURL('https://platform.claude.com')} accessibilityRole="link">
          <Text style={{ color: c.co, marginTop: 10, textDecorationLine: 'underline' }}>API 키 만들기 (platform.claude.com)</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.btn, { backgroundColor: c.co, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: c.coInk, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  h2: { fontSize: 18, fontWeight: '800' },
  p: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12, marginTop: 6 },
  input: { height: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  btn: { minHeight: 46, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
