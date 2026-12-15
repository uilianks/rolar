// Light or dark: the system's choice unless the person picked one in settings (kept on this device).
// index.html applies the stored choice before the first paint; the colours themselves are in app.css.
export type ThemePref = "system" | "light" | "dark";

export function themePref(): ThemePref {
  const stored = localStorage.getItem("theme");
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function setThemePref(pref: ThemePref) {
  if (pref === "system") {
    localStorage.removeItem("theme");
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem("theme", pref);
    document.documentElement.dataset.theme = pref;
  }
}
