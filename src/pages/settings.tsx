// Profile, preferences, the person's own data and the way out.
import { Download, LogOut, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";

import { api, errorText } from "@/lib/api";
import { useLocale, type LocalePref } from "@/lib/i18n";
import { useLeave, useMe, useProfile, useSave } from "@/lib/queries";
import { setThemePref, themePref, type ThemePref } from "@/lib/theme";
import { isMinor } from "@/shared/domain";
import { Avatar, Button, Chips, Confirm, Page } from "@/ui/kit";
import { checkProfile, ProfileFields, type ProfileDraft } from "@/ui/profile-fields";

/** The middle square of a picture as a 256×256 JPEG data URL: what the API stores as the profile photo. */
async function squareJpeg(file: File) {
  const picture = await createImageBitmap(file);
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export default function Settings() {
  const { t, pref: language, setPref: setLanguage } = useLocale();
  const me = useMe().data;
  const profile = useProfile();
  const [draft, setDraft] = useState<ProfileDraft>({ name: profile.name, username: profile.username, belt: profile.belt, stripes: profile.stripes });
  const [problem, setProblem] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemePref>(themePref);
  const [asking, setAsking] = useState(false);

  const save = useSave((input: object) => api("/me/profile", { method: "PATCH", json: input }));
  const setPhoto = useSave(async (file: File) => api("/me/avatar", { method: "PUT", json: { image: await squareJpeg(file) } }));
  const removePhoto = useSave(() => api("/me/avatar", { method: "DELETE" }));
  const signOut = useLeave(() => api("/auth/sign-out", { json: {} }));
  const deleteAccount = useLeave(() => api("/me", { method: "DELETE" }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = checkProfile(draft, t);
    setProblem(problem);
    if (input) save.mutate(input);
  };
  const edited = () => {
    setProblem(null);
    save.reset();
  };

  return (
    <Page title={t.nav.settings}>
      <section className="card">
        <h2>{t.nav.profile}</h2>
        <div className="profile-photo">
          <Avatar name={profile.name} url={profile.avatarUrl} size={72} />
          {isMinor(profile.birthYear) ? (
            <p className="muted">{t.avatar.minorHint}</p>
          ) : (
            <>
              <label className="btn btn-ghost" aria-busy={setPhoto.isPending || undefined}>
                {profile.avatarUrl ? t.avatar.change : t.avatar.choose}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setPhoto.mutate(file);
                    e.target.value = "";
                  }}
                />
              </label>
              {profile.avatarUrl ? (
                <Button kind="quiet" busy={removePhoto.isPending} onClick={() => removePhoto.mutate()}>
                  {t.common.remove}
                </Button>
              ) : null}
            </>
          )}
        </div>
        {setPhoto.error ? (
          <p className="form-error" role="alert">
            {setPhoto.error instanceof Error && !(setPhoto.error instanceof TypeError) ? errorText(setPhoto.error) : t.errors.invalidImage}
          </p>
        ) : null}
        <form className="form" onSubmit={submit}>
          <ProfileFields
            draft={draft}
            birthYear={profile.birthYear}
            onChange={(patch) => {
              setDraft((d) => ({ ...d, ...patch }));
              edited();
            }}
          />
          {problem || save.error ? (
            <p className="form-error" role="alert">
              {problem ?? errorText(save.error)}
            </p>
          ) : null}
          <Button type="submit" block busy={save.isPending}>
            {save.isSuccess ? t.settings.saved : t.settings.saveProfile}
          </Button>
        </form>
      </section>

      <section className="card">
        <h2>{t.settings.preferences}</h2>
        <Chips
          label={t.settings.theme}
          value={theme}
          options={[
            { value: "system", label: t.settings.system },
            { value: "light", label: t.settings.light },
            { value: "dark", label: t.settings.dark },
          ]}
          onChange={(next) => {
            setThemePref(next);
            setTheme(next);
          }}
        />
        <Chips
          label={t.settings.language}
          value={language}
          options={[
            { value: "system", label: t.settings.system },
            { value: "pt", label: t.languageName.pt },
            { value: "en", label: t.languageName.en },
          ]}
          onChange={(next: LocalePref) => setLanguage(next)}
        />
      </section>

      <section className="card">
        <h2>{t.settings.yourData}</h2>
        {/* A plain link: the browser sends the session cookie and saves the file the API names. */}
        <a className="btn btn-ghost" href="/api/me/export" download>
          <Download aria-hidden /> {t.settings.download}
        </a>
        <Button kind="danger" icon={Trash2} onClick={() => setAsking(true)}>
          {t.settings.deleteAccount}
        </Button>
      </section>

      {me?.admin ? (
        <ul className="menu">
          <li>
            <Link to="/admin/academias">
              <span>{t.admin.verifyTitle}</span>
              {me.admin.pendingAcademies ? <small className="badge badge-alert">{me.admin.pendingAcademies}</small> : null}
            </Link>
          </li>
        </ul>
      ) : null}

      <section className="card">
        <h2>{t.settings.account}</h2>
        <p className="muted">{me?.user.email}</p>
        <Button kind="ghost" icon={LogOut} busy={signOut.isPending} onClick={() => signOut.mutate()}>
          {t.onboarding.signOut}
        </Button>
        <p className="muted">
          <Link to="/termos">{t.legal.termsTitle}</Link> · <Link to="/privacidade">{t.legal.privacyTitle}</Link>
        </p>
        <p className="muted">
          {t.nav.openSource}. {t.nav.openSourceText}
        </p>
      </section>

      <Confirm
        open={asking}
        title={t.settings.deleteAccountTitle}
        text={t.settings.deleteAccountText}
        confirmLabel={t.settings.deleteAll}
        busy={deleteAccount.isPending}
        onClose={() => setAsking(false)}
        onConfirm={() => deleteAccount.mutate()}
      />
    </Page>
  );
}
