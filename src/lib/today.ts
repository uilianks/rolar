// Today's date, for the screens that depend on it: today's classes, the day the month opens on, the
// date a roll call is taken for. The academy's tablet stays open for days, and a date worked out while
// rendering would go on being the day the screen was opened; this one follows the clock.
import { useSyncExternalStore } from "react";

import { ymd } from "./format";

let today = ymd(new Date());
const listeners = new Set<() => void>();

/** Looks at the clock (main.tsx does, every half minute and when the screen wakes). On a new date the screens using `useToday` render again; returns whether the date changed. */
export function checkDay() {
  const now = ymd(new Date());
  if (now === today) return false;
  today = now;
  for (const listener of listeners) listener();
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Today as "YYYY-MM-DD"; the component renders again when the date changes. */
export const useToday = () => useSyncExternalStore(subscribe, () => today);
