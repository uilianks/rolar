// The app's language: the browser's unless the person picked one in settings (kept on this device).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { z } from "zod";

import { isLocale, messages, pickLocale, validationMessage, type Locale, type Messages } from "@/shared/i18n";

export type LocalePref = "system" | Locale;

const DEVICE: Locale = pickLocale(navigator.languages);
const stored = localStorage.getItem("locale");
let current: Locale = isLocale(stored) ? stored : DEVICE;

/** The active language, for code outside components (API headers, formatters). */
export function currentLocale() {
  return current;
}

/** The active dictionary outside components; components use `useT` so they re-render on a change. */
export function msg(): Messages {
  return messages(current);
}

type LocaleCtx = { locale: Locale; pref: LocalePref; setPref: (p: LocalePref) => void; t: Messages };
const Ctx = createContext<LocaleCtx | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<LocalePref>(isLocale(stored) ? stored : "system");
  const [locale, setLocale] = useState(current);
  useEffect(() => {
    z.config(locale === "pt" ? z.locales.pt() : z.locales.en());
    document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo<LocaleCtx>(
    () => ({
      locale,
      pref,
      t: messages(locale),
      setPref: (p) => {
        // `current` changes together with the state, never during a render, so formatters called while
        // rendering always agree with the dictionary in the context.
        current = p === "system" ? DEVICE : p;
        if (p === "system") localStorage.removeItem("locale");
        else localStorage.setItem("locale", p);
        setPrefState(p);
        setLocale(current);
      },
    }),
    [locale, pref],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLocale() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLocale outside LocaleProvider");
  return ctx;
}

/** The dictionary of the active language. */
export function useT() {
  return useLocale().t;
}

/** A form's draft as the API takes it, or the first problem found (same rules as the API: shared/domain). */
export function check<S extends z.ZodType>(schema: S, draft: unknown, t: Messages): { input: z.output<S>; problem: null } | { input: null; problem: string } {
  const parsed = schema.safeParse(draft);
  return parsed.success ? { input: parsed.data, problem: null } : { input: null, problem: validationMessage(t, parsed.error.issues[0].message) };
}
