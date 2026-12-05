/** One stretch of time an app was in the foreground, as epoch milliseconds. */
export type AppSession = {
  packageName: string;
  appName: string;
  start: number;
  end: number;
};
