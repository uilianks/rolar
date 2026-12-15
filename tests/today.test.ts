// The clock the screens follow (src/lib/today.ts): the academy's tablet stays open overnight, and at
// the new date "today" must move with it and everything be read again.
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("says the date changed once, when the clock passes midnight", async () => {
  // App code reads the browser as it loads (the language, in lib/i18n): give it one.
  vi.stubGlobal("navigator", { languages: ["pt-PT"] });
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 15, 23, 59));
  const { checkDay } = await import("../src/lib/today");

  expect(checkDay()).toBe(false);
  vi.setSystemTime(new Date(2026, 11, 16, 0, 1));
  expect(checkDay()).toBe(true);
  expect(checkDay()).toBe(false);
});
