# 하루 기록장 — notes for working on this app

## Screen edges (checked on every new feature)
- The app draws edge to edge on Android. Anything at the bottom of the screen must stay clear of the
  phone's navigation bar (back / home / recents), which users have hit twice.
- Every panel that slides up from the bottom uses `src/components/BottomSheet.tsx`. Do not build a
  new bottom `Modal` by hand: BottomSheet measures the safe area inside the popup, keeps at least a
  navigation-bar-height gap on Android, and closes when dragged down.
- Top content uses `useSafeAreaInsets().top` (see `WeekStrip`).
- There is no bottom tab bar: screens are reached from the ☰ menu (`src/components/AppMenu.tsx`), put
  top right on every screen. So each screen keeps its own bottom content (input bars, the end of
  scroll views) above `useSafeAreaInsets().bottom` itself; input bars drop that gap while the keyboard is up.
- A new screen: add it to `ITEMS` in AppMenu and to the `Tabs.Screen` list in `src/app/_layout.tsx`.

## Gestures
- In the browser build, react-native-gesture-handler detectors set `touch-action: none` and block
  touch scrolling; wrap them with `src/components/Gesture.tsx`, which leaves them out on web.
- Timeline: always 0:00–24:00 with no frame around it; it opens scrolled to now (today) or the morning.
  Tap empty space to add, tap an item to edit, long-press and drag an item to move it.
- Item sheet: start › end picked with `DateTimeWheel` (year · month · day · 오전/오후 · hour · minute);
  a wheel sets `sheetDrag.held` so scrolling it does not close the BottomSheet. Colour comes from the
  `ColorPicker` popup (`Item.color`, drawn through `itemColors`).
- Today's top calendar (`WeekStrip`): pull down for more (day → week → month → full-screen month with
  plan titles), push up for less, swipe sideways to move. The phone column is not on the Today screen;
  app usage is on the 피드백 screen (하루).
- 피드백 (`src/app/review.tsx`): 하루 · 주간 · 월간 · 연간. Period totals are pure functions in `src/lib/period.ts` (tested);
  period reviews are stored under `fb:<week|month|year>:…` (store.ts `useReflection`).

## 계획하기 (`src/app/plan.tsx`)
- Three lists in `src/lib/todos.ts`, stored under `todos`, `goals`, `donts`: to-dos and goals carry an
  optional deadline (`due`, YYYY-MM-DD) picked in a BottomSheet with `DateTimeWheel dateOnly`.

## Build and release
- Build an APK only when the user asks ("빌드해줘").
- Web preview / claude.ai artifact: `npm i --no-save react-native-web react-dom && node scripts/build-artifact.mjs`.
- Checks: `npm run typecheck`, `npm test`.
