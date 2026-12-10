import { router, usePathname, type Href } from 'expo-router';
import { useRef, type ReactNode } from 'react';
import { PanResponder, View } from 'react-native';

/** Screens in swipe order: a swipe to the left goes right along this list, to the right goes back. */
export const SCREENS: { href: Href; path: string }[] = [
  { href: '/', path: '/' },
  { href: '/plan' as Href, path: '/plan' },
  { href: '/review', path: '/review' },
  { href: '/settings', path: '/settings' },
];

/** Set while something else owns a sideways finger (dragging a timeline item), so the screen stays put. */
export const swipeNav = { held: false };

/**
 * Swipe sideways anywhere on a screen to go to the next or previous one. Children that take sideways
 * swipes themselves (the Today calendar strip) are asked first and keep them.
 */
export function SwipeNav({ children }: { children: ReactNode }) {
  const path = usePathname();
  const here = useRef(path);
  here.current = path;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => !swipeNav.held && Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      // Once a clearly sideways swipe is ours, a scroll view does not take it over.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (swipeNav.held || Math.abs(g.dx) < 70 || Math.abs(g.dx) < 1.5 * Math.abs(g.dy)) return;
        const i = SCREENS.findIndex((s) => s.path === here.current);
        if (i < 0) return;
        const next = SCREENS[i + (g.dx < 0 ? 1 : -1)];
        if (next) router.navigate(next.href);
      },
    }),
  ).current;
  return (
    <View style={{ flex: 1 }} {...pan.panHandlers}>
      {children}
    </View>
  );
}
