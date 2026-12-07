import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

/**
 * GestureDetector on phones. In a browser it sets touch-action: none on what it wraps, which stops
 * touch scrolling there, so the web build leaves gestures out (buttons cover zoom and week changes).
 */
export function Gesture<G>({ gesture, children }: { gesture: G; children: ReactNode }) {
  if (Platform.OS === 'web') return <>{children}</>;
  return <GestureDetector gesture={gesture as never}>{children}</GestureDetector>;
}
