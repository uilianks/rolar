// The profile as a form, shared by the sign-up screen and settings.
import { check, useT } from "@/lib/i18n";
import { beltOptions, profilePatch, type Belt } from "@/shared/domain";
import type { Messages } from "@/shared/i18n";

import { BeltBar, Chips, Field } from "./kit";

export type ProfileDraft = { name: string; username: string; belt: Belt; stripes: number };

/** "João Sá" → "joao_sa": a starting point for the username, which the person can change. */
export function suggestUsername(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
}

/** The draft as the API takes it, or the first problem found (same rules as the API: shared/domain). */
export function checkProfile(draft: ProfileDraft, t: Messages) {
  return check(profilePatch, draft, t);
}

/** Belt and stripes, for a profile or a student's record. Coloured belts have up to 4 stripes; a black belt counts degrees. */
export function BeltFields({ belt, stripes, birthYear, onChange }: { belt: Belt; stripes: number; birthYear: number | null; onChange: (patch: { belt: Belt; stripes: number }) => void }) {
  const t = useT();
  const maxStripes = belt === "black" ? 6 : 4;
  return (
    <>
      <Chips
        label={t.profile.belt}
        value={belt}
        options={beltOptions(birthYear, belt).map((b) => ({ value: b, label: t.belt[b] }))}
        onChange={(next) => onChange({ belt: next, stripes: Math.min(stripes, next === "black" ? 6 : 4) })}
      />
      <Chips label={t.profile.stripes} value={stripes} options={Array.from({ length: maxStripes + 1 }, (_, n) => ({ value: n, label: n }))} onChange={(next) => onChange({ belt, stripes: next })} />
      <BeltBar belt={belt} stripes={stripes} />
    </>
  );
}

export function ProfileFields({ draft, birthYear, onChange }: { draft: ProfileDraft; birthYear: number | null; onChange: (patch: Partial<ProfileDraft>) => void }) {
  const t = useT();
  return (
    <>
      <Field label={t.onboarding.name}>
        <input className="input" autoComplete="name" required maxLength={80} value={draft.name} onChange={(e) => onChange({ name: e.target.value })} />
      </Field>
      <Field label={t.onboarding.username}>
        <input
          className="input"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={3}
          maxLength={30}
          placeholder={t.onboarding.usernamePlaceholder}
          value={draft.username}
          onChange={(e) => onChange({ username: e.target.value.toLowerCase() })}
        />
      </Field>
      <BeltFields belt={draft.belt} stripes={draft.stripes} birthYear={birthYear} onChange={onChange} />
    </>
  );
}
