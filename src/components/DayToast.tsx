import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { deleteItems, editItem } from '../lib/commands';
import { saveDay } from '../lib/store';
import { fm } from '../lib/time';
import type { Day, Item, Kind } from '../lib/types';
import { useTheme } from './theme';

export type Toast = { msg: string; err?: boolean; undo?: { date: string; day: Day } | { date: string; day: Day }[] };

/**
 * Deleting and moving items on a timeline, each with an undo in a short message.
 * Shared by the Today screen and 계획하기's timetable.
 */
export function useDayEdits(date: string, day: Day) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = (t: Toast) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), t.err ? 5000 : 7000);
  };
  const remove = async (kind: Kind, items: Item[]) => {
    if (!items.length) return;
    const before = structuredClone(day);
    await deleteItems(
      date,
      kind,
      items.map((x) => x.id),
    );
    show({ msg: items.length === 1 ? `지웠어요: ${items[0].t}` : `${items.length}개를 지웠어요.`, undo: { date, day: before } });
  };
  const move = async (kind: Kind, x: Item, s: number, e: number) => {
    const before = structuredClone(day);
    await editItem(date, kind, x.id, { s, e });
    show({ msg: `옮겼어요: ${x.t} ${fm(s)}–${fm(e)}`, undo: { date, day: before } });
  };
  return { toast, show, remove, move };
}

export function ToastLine({ toast, onShow }: { toast: Toast | null; onShow: (t: Toast) => void }) {
  const c = useTheme();
  if (!toast) return null;
  return (
    <View style={st.toast}>
      <Text style={{ flex: 1, color: toast.err ? c.ph : c.ink, fontWeight: toast.err ? '700' : '400' }}>{toast.msg}</Text>
      {toast.undo && (
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={async () => {
            for (const u of ([] as { date: string; day: Day }[]).concat(toast.undo!)) await saveDay(u.date, u.day);
            onShow({ msg: '되돌렸어요.' });
          }}
        >
          <Text style={{ color: c.co, fontWeight: '700', textDecorationLine: 'underline' }}>되돌리기</Text>
        </Pressable>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
});
