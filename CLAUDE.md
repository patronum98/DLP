# 하루 기록장 — notes for working on this app

## Screen edges (checked on every new feature)
- The app draws edge to edge on Android. Anything at the bottom of the screen must stay clear of the
  phone's navigation bar (back / home / recents), which users have hit twice.
- Every panel that slides up from the bottom uses `src/components/BottomSheet.tsx`. Do not build a
  new bottom `Modal` by hand: BottomSheet measures the safe area inside the popup, keeps at least a
  navigation-bar-height gap on Android, and closes when dragged down.
- Top content uses `useSafeAreaInsets().top` (see `WeekStrip`).
- There is no bottom tab bar: screens are reached from the ☰ menu (`src/components/AppMenu.tsx`), put
  top right on every screen, or by swiping sideways (`src/components/SwipeNav.tsx`, order in `SCREENS`:
  오늘 → 계획하기 → 피드백 → 설정). Something that owns a sideways drag sets `swipeNav.held` (timeline item drag). So each screen keeps its own bottom content (input bars, the end of
  scroll views) above `useSafeAreaInsets().bottom` itself; input bars drop that gap while the keyboard is up.
- A new screen: add it to `ITEMS` in AppMenu, `SCREENS` in SwipeNav and the `Tabs.Screen` list in `src/app/_layout.tsx`.
- Today's bottom is `TodoBar`: one dot per open to-do; push up or tap for the to-do sheet (ticking removes a dot).
  It carries the `insets.bottom` gap for that screen.

## Gestures
- In the browser build, react-native-gesture-handler detectors set `touch-action: none` and block
  touch scrolling; wrap them with `src/components/Gesture.tsx`, which leaves them out on web.
- Timeline: always 0:00–24:00 with no frame around it and no zoom; today it opens with the orange now-line
  in the middle of the screen, other days near the morning. `addKinds` says which columns take a tap on
  empty space; tap an item to edit, long-press and drag an item to move it.
- Today (`src/app/index.tsx`): plans are made only in 계획하기, never added here; the 실제 column still takes
  taps to record what was done. The top calendar starts as just the date (`calMode` 'day').
- Item sheet: start › end picked with `DateTimeWheel` (year · month · day · 오전/오후 · hour · minute);
  a wheel sets `sheetDrag.held` so scrolling it does not close the BottomSheet. Colour comes from the
  `ColorPicker` popup (`Item.color`, drawn through `itemColors`).
- Today's top calendar (`WeekStrip`): pull down for more (day → week → month → full-screen month with
  plan titles), push up for less, swipe sideways to move (a day, a week, or a month in month/full view). Sideways is
  claimed in the capture phase so day cells and SwipeNav never take it; `CalendarSheet` (date popup) swipes months the same way. The phone column is not on the Today screen;
  app usage is on the 피드백 screen (하루).
- 피드백 (`src/app/review.tsx`): 하루 · 주간 · 월간 · 연간. Period totals are pure functions in `src/lib/period.ts` (tested);
  period reviews are stored under `fb:<week|month|year>:…` (store.ts `useReflection`).

## 계획하기 (`src/app/plan.tsx`)
- First tab 시간표 (`src/components/PlanTimetable.tsx`): one day's plans only (`columns={['plan']}`), a date
  ‹ › row, a prompt run with `run(text, date, 'plan')`, which refuses 실제, notes and 했어/못했어 checks.
  ItemSheet gets `kinds={['plan']} planning` (no 실제 segment, no 체크). "지난 일정 삭제" clears finished plans of
  the day or of every day up to now (`pastPlans` in `src/lib/past.ts`, tested; `clearPastPlans` with undo).
  `/plan?tab=todos` opens a list tab.
- Three lists in `src/lib/todos.ts`, stored under `todos`, `goals`, `donts`: to-dos and goals carry an
  optional deadline (`due`, YYYY-MM-DD) picked in a BottomSheet with `DateTimeWheel dateOnly`.

## 알림 (alerts and reminders)
- When to ring is pure and tested in `src/lib/alerts.ts`: `planAlerts` (each plan `planLead` minutes before, or its own
  `Item.alarm`; -1 is none), `todoAlerts` (`Todo.remind`, "YYYY-MM-DDTHH:MM" local), daily nudges `DAILY`.
- `src/lib/notify.ts` (expo-notifications) cancels and rebuilds every scheduled alert on any day save, to-do change,
  setting change and app foreground (`useAlerts()` in `_layout.tsx`); next 7 days of plans, at most 60 waiting
  (iPhone keeps 64). Tapping an alert opens its screen (`data.url`). Nothing rings in the web preview (`canNotify`).
- Settings › 알림: default lead, daily reminders with times (`DateTimeWheel timeOnly`), a 5-second test alert.
  계획하기 › 할 일: "⏰ 알림" per to-do (`RemindSheet`). Plan sheet: 알림 chips.
- After adding a native module: `CI=1 npx expo prebuild -p android --no-install` (android/ is not in git).

## Basic mode, calendar, backup, AI
- Basic mode: nothing asks for a permission on its own. `Welcome` (first launch, on Today) and 설정 offer each
  extra (alerts, calendar, location, usage access) and ask only when tapped. Keep it that way for new features.
- Calendar (`src/lib/calendar.ts`, expo-calendar): reads the phone's calendars (Google accounts on the phone,
  Samsung …), one way. Timed events from 14 days back to 60 ahead become plans with ids `c-…`, `auto`,
  `cal` (calendar name), its colour and `alarm: -1`; merge rules in `src/lib/calendarMap.ts` (tested) keep
  deletions (`dismissed`) and edits (`overrides`). Runs at start and on foreground (`useCalendarSync`).
- Backup (`src/lib/backup.ts`, format in `backupFormat.ts`, tested): every AsyncStorage key to a JSON file shared
  with the share sheet; restore picks a file, keeps a copy in `before-restore.json`, then `reloadDays/Lists/Notify`.
  Android Auto Backup is on (`allowBackup`), so app data also goes to the Google account.
- Sync (optional sign-in, `src/lib/cloud.ts`, Supabase): email 6-digit code (`signInWithOtp`/`verifyOtp`), then each
  AsyncStorage key is one row of `haru_kv` (`supabase/schema.sql`: RLS per user, server-set `updated_at`, `delete_my_account`).
  What a sync does is pure and tested in `src/lib/cloudPlan.ts` (`planSync`: per-key hashes of the last agreed value; changed on
  both sides → days and id lists merged item by item). Phone-only keys (`isShared`): calendar/notify/settings/welcome, `sync:*`,
  `sb-*`; calendar plans (`c-…`) never leave the phone. Runs at start, on foreground, 5 s after a day or list change (`useCloudSync`).
  Needs `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY` (anon key) in `.env.local`; without them `cloudReady` is false.
  A new stored key is synced automatically; add it to `LOCAL_KEYS` if it describes the phone, not the person.
- AI: no key in the app. `src/lib/ai.ts` talks to a relay server at `EXPO_PUBLIC_AI_URL`; without it `aiReady`
  is false and AI buttons are hidden. A key an older version saved is deleted at start (`forgetOldKey`).

## Build and release
- Build an APK only when the user asks ("빌드해줘").
- Web preview / claude.ai artifact: `npm i --no-save react-native-web react-dom@<react's exact version> && node scripts/build-artifact.mjs`
  (the script stops if react-dom differs from react: a mismatch shows a blank page).
- Checks: `npm run typecheck`, `npm test`.
