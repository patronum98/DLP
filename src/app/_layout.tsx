// Background tasks must be defined before anything renders, so the OS can deliver location while the app is closed.
import '../lib/location';

import { Tabs } from 'expo-router/js-tabs';
import { Text, type ColorValue } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useTheme } from '../components/theme';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return <Text style={{ color, fontSize: 18, fontWeight: '800' }}>{glyph}</Text>;
  };

export default function Layout() {
  const c = useTheme();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: c.co,
          tabBarInactiveTintColor: c.mute,
          tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line },
          sceneStyle: { backgroundColor: c.bg },
          // The tab bar would otherwise ride up on the keyboard and sit between it and the input.
          tabBarHideOnKeyboard: true,
        }}
      >
        <Tabs.Screen name="index" options={{ title: '오늘', tabBarIcon: icon('◷') }} />
        <Tabs.Screen name="review" options={{ title: '마무리', tabBarIcon: icon('✎') }} />
        <Tabs.Screen name="settings" options={{ title: '설정', tabBarIcon: icon('⚙') }} />
      </Tabs>
    </GestureHandlerRootView>
  );
}
