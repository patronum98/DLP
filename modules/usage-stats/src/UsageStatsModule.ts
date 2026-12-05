import { NativeModule, requireOptionalNativeModule } from 'expo';

import type { AppSession } from './UsageStats.types';

declare class UsageStatsModule extends NativeModule<{}> {
  hasPermission(): boolean;
  openSettings(): void;
  getSessions(startMs: number, endMs: number): Promise<AppSession[]>;
}

/** Android only. `null` on iOS and in Expo Go, where the native code is not built in. */
export default requireOptionalNativeModule<UsageStatsModule>('UsageStats');
