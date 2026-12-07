# 하루 기록장 — notes for working on this app

## Screen edges (checked on every new feature)
- The app draws edge to edge on Android. Anything at the bottom of the screen must stay clear of the
  phone's navigation bar (back / home / recents), which users have hit twice.
- Every panel that slides up from the bottom uses `src/components/BottomSheet.tsx`. Do not build a
  new bottom `Modal` by hand: BottomSheet measures the safe area inside the popup, keeps at least a
  navigation-bar-height gap on Android, and closes when dragged down.
- Top content uses `useSafeAreaInsets().top` (see `WeekStrip`).

## Gestures
- In the browser build, react-native-gesture-handler detectors set `touch-action: none` and block
  touch scrolling; wrap them with `src/components/Gesture.tsx`, which leaves them out on web.
- Timeline: tap empty space to add, tap an item to edit, long-press and drag an item to move it.

## Build and release
- Build an APK only when the user asks ("빌드해줘").
- Web preview / claude.ai artifact: `npm i --no-save react-native-web react-dom && node scripts/build-artifact.mjs`.
- Checks: `npm run typecheck`, `npm test`.
