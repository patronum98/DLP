import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { canBackup, lastBackup, pickBackup, restoreBackup, shareBackup } from '../lib/backup';
import type { Backup, BackupSummary } from '../lib/backupFormat';
import { cloudReady, deleteAccount, sendCode, signOut, syncNow, useCloud, verifyCode } from '../lib/cloud';
import { askCalendar, calPermission, canCalendar, phoneCalendars, saveCal, syncCalendar, useCal, type PhoneCalendar } from '../lib/calendar';
import { BottomSheet } from './BottomSheet';
import { useTheme } from './theme';

function Btn({ label, onPress, soft, busy }: { label: string; onPress: () => void; soft?: boolean; busy?: boolean }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={({ pressed }) => [st.btn, { backgroundColor: soft ? c.soft : c.co, opacity: busy || pressed ? 0.7 : 1 }]}>
      {busy ? <ActivityIndicator color={soft ? c.ink : c.coInk} /> : <Text style={{ color: soft ? c.ink : c.coInk, fontWeight: '700' }}>{label}</Text>}
    </Pressable>
  );
}

/** 설정 › 캘린더 연동: which of the phone's calendars (Google, Samsung …) show up as plans. */
export function CalendarCard() {
  const c = useTheme();
  const [note, onMsg] = useState('');
  const { ids } = useCal();
  const [perm, setPerm] = useState<'granted' | 'denied' | 'ask'>('ask');
  const [cals, setCals] = useState<PhoneCalendar[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    if (!canCalendar) return;
    calPermission().then(
      async (p) => {
        setPerm(p);
        if (p === 'granted') setCals(await phoneCalendars().catch(() => []));
      },
      () => {},
    );
  }, []);
  useFocusEffect(refresh);

  const connect = async () => {
    if (perm === 'denied') return Linking.openSettings();
    if (!(await askCalendar())) return onMsg('캘린더 권한을 허용해야 일정을 가져올 수 있어요.');
    const list = await phoneCalendars();
    setPerm('granted');
    setCals(list);
    // At first everything the phone shows is brought in; switch off what is not wanted.
    if (!ids.length) await saveCal({ ids: list.map((x) => x.id) });
  };
  const importNow = async () => {
    setBusy(true);
    try {
      const n = await syncCalendar();
      onMsg(`캘린더에서 일정 ${n}개를 가져왔어요 (지난 2주 ~ 앞으로 두 달).`);
    } catch {
      onMsg('캘린더를 읽지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  let account = '';
  return (
    <View style={[st.card, { borderColor: c.line }]}>
      <Text style={[st.h2, { color: c.ink }]}>캘린더 연동</Text>
      <Text style={[st.p, { color: c.mute }]}>
        구글 캘린더, 삼성 캘린더처럼 휴대폰 캘린더 앱에 보이는 일정을 계획으로 가져와요. 휴대폰에 로그인된 구글 계정의 일정도 함께 보여요. 가져온 일정은 캘린더 색으로 표시되고, 여기서 고치거나 지워도
        원래 캘린더는 바뀌지 않아요.
      </Text>
      {!canCalendar ? (
        <Text style={[st.p, { color: c.ph }]}>미리보기(웹)에서는 캘린더를 읽을 수 없어요. 휴대폰 앱에서 연결해 주세요.</Text>
      ) : perm !== 'granted' ? (
        <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
          <Btn label={perm === 'denied' ? '휴대폰 설정에서 캘린더 허용' : '캘린더 연결하기'} onPress={connect} />
        </View>
      ) : (
        <>
          {cals.length === 0 && <Text style={[st.p, { color: c.mute }]}>휴대폰에 캘린더가 없어요. 캘린더 앱에서 구글 계정을 추가해 보세요.</Text>}
          {cals.map((x) => {
            const head = x.account !== account ? (account = x.account) : null;
            const on = ids.includes(x.id);
            return (
              <View key={x.id}>
                {head && <Text style={[st.account, { color: c.mute }]}>{head}</Text>}
                <View style={[st.row, { borderTopColor: c.line }]}>
                  <View style={[st.swatch, { backgroundColor: x.color ?? c.co }]} />
                  <Text style={{ flex: 1, color: c.ink, fontSize: 15 }} numberOfLines={1}>
                    {x.title}
                  </Text>
                  <Switch
                    value={on}
                    onValueChange={(v) => saveCal({ ids: v ? [...ids, x.id] : ids.filter((id) => id !== x.id) })}
                    trackColor={{ true: c.co }}
                    accessibilityLabel={`${x.title} 가져오기`}
                  />
                </View>
              </View>
            );
          })}
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Btn label="지금 가져오기" onPress={importNow} busy={busy} />
          </View>
          <Text style={[st.p, { color: c.mute }]}>앱을 열 때마다 자동으로 새로 가져와요. 하루 종일 일정(공휴일·생일 등)은 시간표에 넣지 않아요.</Text>
        </>
      )}
      {!!note && <Text style={[st.p, { color: c.co, fontWeight: '700' }]}>{note}</Text>}
    </View>
  );
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '알 수 없음';
};

/** 설정 › 동기화: optional sign-in with an emailed code, then records follow the person to other phones. */
export function SyncCard() {
  const c = useTheme();
  const cloud = useCloud();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<'' | 'send' | 'verify' | 'out' | 'delete'>('');
  const [note, onMsg] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const input = [st.input, { borderColor: c.line, color: c.ink }];
  const act = async (b: typeof busy, fn: () => Promise<void>) => {
    setBusy(b);
    onMsg('');
    try {
      await fn();
    } catch (e) {
      onMsg(e instanceof Error ? e.message : '잠시 뒤 다시 해 주세요.');
    } finally {
      setBusy('');
    }
  };

  return (
    <View style={[st.card, { borderColor: c.line }]}>
      <Text style={[st.h2, { color: c.ink }]}>동기화</Text>
      <Text style={[st.p, { color: c.mute }]}>
        로그인하면 계획·기록·할 일·피드백이 같은 계정으로 로그인한 다른 휴대폰(안드로이드·아이폰)과 자동으로 맞춰져요. 로그인하지 않아도 앱은 지금처럼 이 휴대폰에서 그대로 쓸 수 있어요.
      </Text>
      {!cloudReady ? (
        <Text style={[st.p, { color: c.ph }]}>이 버전에는 동기화 서버가 아직 연결되지 않았어요.</Text>
      ) : cloud.email ? (
        <>
          <Text style={[st.p, { color: c.ink, fontWeight: '700' }]}>{cloud.email}</Text>
          <Text style={[st.p, { color: c.mute }]}>{cloud.busy ? '동기화하는 중…' : cloud.last ? `마지막 동기화: ${when(cloud.last)}` : '아직 동기화하지 않았어요.'}</Text>
          {!!cloud.error && <Text style={[st.p, { color: c.co, fontWeight: '700' }]}>{cloud.error}</Text>}
          <View style={st.acts}>
            <Btn label="지금 동기화" busy={cloud.busy} onPress={() => void syncNow()} />
            <Btn soft label="로그아웃" busy={busy === 'out'} onPress={() => act('out', signOut)} />
          </View>
          <Text style={[st.p, { color: c.mute }]}>로그아웃해도 이 휴대폰의 기록은 그대로 남아요. 휴대폰 캘린더에서 가져온 일정, 알림·위치 설정은 휴대폰마다 따로예요.</Text>
          <Pressable accessibilityRole="button" onPress={() => setAskDelete(true)} hitSlop={8} style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Text style={{ color: c.mute, textDecorationLine: 'underline', fontSize: 13 }}>계정 삭제</Text>
          </Pressable>
        </>
      ) : (
        <>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="이메일 주소"
            placeholderTextColor={c.mute}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            style={[input, { marginTop: 12 }]}
          />
          {sent && (
            <TextInput
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))}
              placeholder="메일로 받은 숫자 코드"
              placeholderTextColor={c.mute}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              style={[input, { marginTop: 8, letterSpacing: 4 }]}
            />
          )}
          <View style={st.acts}>
            {sent && (
              <Btn
                label="로그인"
                busy={busy === 'verify'}
                onPress={() =>
                  act('verify', async () => {
                    if (code.length < 6) throw new Error('메일로 받은 코드를 넣어 주세요.');
                    await verifyCode(email, code);
                    setSent(false);
                    setCode('');
                  })
                }
              />
            )}
            <Btn
              soft={sent}
              label={sent ? '코드 다시 받기' : '이메일로 코드 받기'}
              busy={busy === 'send'}
              onPress={() =>
                act('send', async () => {
                  if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('이메일 주소를 확인해 주세요.');
                  await sendCode(email);
                  setSent(true);
                  onMsg('메일로 코드를 보냈어요. 메일이 안 보이면 스팸함도 확인해 주세요.');
                })
              }
            />
          </View>
          <Text style={[st.p, { color: c.mute }]}>비밀번호 없이 메일로 받은 코드로 로그인해요. 처음이면 계정이 만들어지고, 이 휴대폰의 기록이 계정에 올라가요.</Text>
        </>
      )}
      {!!note && <Text style={[st.p, { color: c.co, fontWeight: '700' }]}>{note}</Text>}
      {askDelete && (
        <BottomSheet onClose={() => setAskDelete(false)}>
          <Text style={[st.h2, { color: c.ink }]}>계정을 삭제할까요?</Text>
          <Text style={[st.p, { color: c.ink, fontSize: 15 }]}>서버에 올라간 기록과 계정이 모두 지워지고 되돌릴 수 없어요. 이 휴대폰에 있는 기록은 그대로 남아요.</Text>
          <View style={st.acts}>
            <Btn soft label="취소" onPress={() => setAskDelete(false)} />
            <View style={{ flex: 1 }} />
            <Btn
              label="삭제하기"
              busy={busy === 'delete'}
              onPress={() =>
                act('delete', async () => {
                  await deleteAccount();
                  setAskDelete(false);
                  onMsg('계정을 삭제했어요.');
                })
              }
            />
          </View>
        </BottomSheet>
      )}
    </View>
  );
}

/** 설정 › 백업: a file to keep elsewhere, and restoring from one. */
export function BackupCard() {
  const c = useTheme();
  const [note, onMsg] = useState('');
  const [last, setLast] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'save' | 'pick' | 'restore'>('');
  const [found, setFound] = useState<{ backup: Backup; summary: BackupSummary } | null>(null);
  useFocusEffect(
    useCallback(() => {
      lastBackup().then(setLast, () => {});
    }, []),
  );
  return (
    <View style={[st.card, { borderColor: c.line }]}>
      <Text style={[st.h2, { color: c.ink }]}>백업 · 복원</Text>
      <Text style={[st.p, { color: c.mute }]}>
        기록은 이 휴대폰에 저장돼요.{' '}
        {Platform.OS === 'ios' ? '아이클라우드 백업을 켜 두면 앱 데이터도 함께 백업돼요. ' : '휴대폰 설정 › Google › 백업이 켜져 있으면 앱 데이터도 구글 계정에 자동으로 백업돼요. '}
        직접 백업 파일을 만들어 구글 드라이브나 카카오톡 "나에게 보내기"에 두면, 새 휴대폰에서 그 파일로 그대로 복원할 수 있어요.
      </Text>
      {!canBackup ? (
        <Text style={[st.p, { color: c.ph }]}>미리보기(웹)에서는 백업 파일을 만들 수 없어요. 휴대폰 앱에서 해 주세요.</Text>
      ) : (
        <>
          <Text style={[st.p, { color: c.ink, fontWeight: '700' }]}>마지막 백업: {last ? when(last) : '아직 없음'}</Text>
          <View style={[st.acts]}>
            <Btn
              label="백업 파일 만들기"
              busy={busy === 'save'}
              onPress={async () => {
                setBusy('save');
                try {
                  await shareBackup();
                  setLast(await lastBackup());
                } catch {
                  onMsg('백업 파일을 만들지 못했어요.');
                } finally {
                  setBusy('');
                }
              }}
            />
            <Btn
              soft
              label="백업 파일로 복원"
              busy={busy === 'pick'}
              onPress={async () => {
                setBusy('pick');
                try {
                  const f = await pickBackup();
                  if (f) setFound(f);
                } catch (e) {
                  onMsg(e instanceof Error ? e.message : '백업 파일을 읽지 못했어요.');
                } finally {
                  setBusy('');
                }
              }}
            />
          </View>
        </>
      )}
      {!!note && <Text style={[st.p, { color: c.co, fontWeight: '700' }]}>{note}</Text>}
      {found && (
        <BottomSheet onClose={() => setFound(null)}>
          <Text style={[st.h2, { color: c.ink }]}>이 백업으로 복원할까요?</Text>
          <Text style={[st.p, { color: c.ink, fontSize: 15 }]}>
            {when(found.summary.createdAt)}에 만든 백업 · 기록한 날 {found.summary.days}일 · 할 일 {found.summary.todos}개
          </Text>
          <Text style={[st.p, { color: c.mute }]}>같은 날짜의 기록은 백업 내용으로 바뀌고, 백업에 없는 기록은 그대로 남아요. 복원 전 기록은 앱 안에 따로 보관해 둬요.</Text>
          <View style={st.acts}>
            <Btn soft label="취소" onPress={() => setFound(null)} />
            <View style={{ flex: 1 }} />
            <Btn
              label="복원하기"
              busy={busy === 'restore'}
              onPress={async () => {
                setBusy('restore');
                try {
                  await restoreBackup(found.backup);
                  onMsg('복원했어요.');
                } catch {
                  onMsg('복원하지 못했어요. 기록은 바뀌지 않았어요.');
                } finally {
                  setBusy('');
                  setFound(null);
                }
              }}
            />
          </View>
        </BottomSheet>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 16 },
  h2: { fontSize: 18, fontWeight: '800' },
  p: { fontSize: 14, lineHeight: 20, marginTop: 6 },
  account: { fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 46, paddingHorizontal: 12, fontSize: 16 },
  btn: { minHeight: 46, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
