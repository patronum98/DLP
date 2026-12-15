// Background tasks must be defined before anything renders, so the OS can deliver location while the app is closed.
import '../lib/location';

import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SwipeNav } from '../components/SwipeNav';
import { useTheme } from '../components/theme';
import { forgetOldKey } from '../lib/ai';
import { useCalendarSync } from '../lib/calendar';
import { useCloudSync } from '../lib/cloud';
import { useAlerts } from '../lib/notify';

export default function Layout() {
  const c = useTheme();
  // Plan alerts and reminders: kept in step with plans, to-dos and settings.
  useAlerts();
  // Google · Samsung … calendars chosen in 설정, imported as plans.
  useCalendarSync();
  // Signed-in sync with the person's other phones (설정 › 동기화); nothing without sign-in.
  useCloudSync();
  // The app no longer takes a Claude key: remove one an earlier version stored.
  useEffect(() => void forgetOldKey(), []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Swipe sideways: 오늘 ↔ 계획하기 ↔ 피드백 ↔ 설정. */}
      <SwipeNav>
        <Tabs
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: c.bg },
            // Screens slide in from the side they are swiped from.
            animation: 'shift',
          }}
          // No bottom bar: screens are reached from the ☰ menu at the top right (components/AppMenu).
          tabBar={() => null}
        >
          <Tabs.Screen name="index" options={{ title: '오늘' }} />
          <Tabs.Screen name="plan" options={{ title: '계획하기' }} />
          <Tabs.Screen name="review" options={{ title: '피드백' }} />
          <Tabs.Screen name="settings" options={{ title: '설정' }} />
        </Tabs>
      </SwipeNav>
    </GestureHandlerRootView>
  );
}
