// Registering an academy, or correcting a registration that waits for review or was refused.
// A person checks every registration against the official channels before the academy opens.
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router";

import { useAcademy, type Academy } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { academyInput, REQUESTER_ROLES, type RequesterRole } from "@/shared/domain";
import { Button, Chips, Field, Loaded, Page } from "@/ui/kit";

type Draft = Record<"name" | "affiliation" | "address" | "postalCode" | "city" | "country" | "phone" | "email" | "website" | "instagram" | "proof", string> & { requesterRole: RequesterRole };

function Form({ academy }: { academy?: Academy }) {
  const t = useT();
  const navigate = useNavigate();
  const r = academy?.registration;
  const [d, setD] = useState<Draft>({
    name: academy?.name ?? "",
    affiliation: academy?.affiliation ?? "",
    address: academy?.address ?? "",
    postalCode: r?.postalCode ?? "",
    city: academy?.city ?? "",
    country: academy?.country ?? "PT",
    phone: r?.phone ?? "",
    email: r?.email ?? "",
    website: academy?.website ?? "",
    instagram: academy?.instagram ?? "",
    requesterRole: r?.requesterRole ?? "owner",
    proof: r?.proof ?? "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const save = useSave((input: object) => api<{ slug: string }>(academy ? `/academies/${academy.id}` : "/academies", { method: academy ? "PUT" : "POST", json: input }));

  const set = (patch: Partial<Draft>) => {
    setD((old) => ({ ...old, ...patch }));
    setProblem(null);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = check(academyInput, d, t);
    setProblem(problem);
    if (input) save.mutate(input, { onSuccess: (saved) => navigate(`/academia/${saved.slug}`, { replace: true }) });
  };
  const text = (key: Exclude<keyof Draft, "requesterRole">, label: string, more: { placeholder?: string; type?: string; hint?: string; maxLength?: number; autoComplete?: string } = {}) => (
    <Field label={label} hint={more.hint}>
      <input className="input" type={more.type} placeholder={more.placeholder} maxLength={more.maxLength} autoComplete={more.autoComplete} value={d[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </Field>
  );

  return (
    <form className="form" onSubmit={submit}>
      <div className="notice">
        <strong>{t.newAcademy.verifiedTitle}</strong>
        <p className="muted">{t.newAcademy.verifiedText}</p>
      </div>
      {r?.reviewNote ? (
        <div className="notice" role="status">
          <strong>{t.newAcademy.rejectReason}</strong>
          <p className="pre">{r.reviewNote}</p>
        </div>
      ) : null}

      <h2>{t.newAcademy.theAcademy}</h2>
      {text("name", t.newAcademy.name, { placeholder: t.newAcademy.namePlaceholder, maxLength: 80 })}
      {text("affiliation", t.newAcademy.affiliation, { placeholder: t.newAcademy.affiliationPlaceholder, maxLength: 80 })}
      {text("address", t.newAcademy.address, { placeholder: t.newAcademy.addressPlaceholder, maxLength: 200 })}
      <div className="cols-2">
        {text("postalCode", t.newAcademy.postalCode, { maxLength: 20 })}
        {text("city", t.newAcademy.city, { maxLength: 80 })}
      </div>
      {text("country", t.newAcademy.country, { hint: t.validation.country, maxLength: 2 })}

      <h2>{t.newAcademy.channels}</h2>
      <p className="muted">{t.newAcademy.channelsText}</p>
      {text("phone", t.newAcademy.phone, { type: "tel", autoComplete: "off" })}
      {text("email", t.newAcademy.email, { type: "email", placeholder: t.newAcademy.emailPlaceholder, autoComplete: "off" })}
      {text("website", t.newAcademy.website, { type: "url", placeholder: "https://" })}
      {text("instagram", "Instagram", { placeholder: "@", hint: t.newAcademy.instagramHint })}

      <h2>{t.newAcademy.youAndAcademy}</h2>
      <Chips label={t.newAcademy.role} value={d.requesterRole} options={REQUESTER_ROLES.map((value) => ({ value, label: t.requesterRole[value] }))} onChange={(requesterRole) => set({ requesterRole })} />
      <Field label={t.newAcademy.proof}>
        <textarea className="input" placeholder={t.newAcademy.proofPlaceholder} maxLength={2000} value={d.proof} onChange={(e) => set({ proof: e.target.value })} />
      </Field>

      {problem || save.error ? (
        <p className="form-error" role="alert">
          {problem ?? errorText(save.error)}
        </p>
      ) : null}
      <Button type="submit" block busy={save.isPending}>
        {academy ? t.newAcademy.resubmit : t.newAcademy.submit}
      </Button>
    </form>
  );
}

function Fix({ id }: { id: string }) {
  const t = useT();
  const academy = useAcademy(id);
  return (
    <Loaded query={academy}>
      {(a) =>
        // Only the person who registered it gets the registration back, and an approved academy is corrected by the reviewers.
        a.registration && a.status !== "approved" ? (
          <Page title={t.newAcademy.fixTitle} back={`/academia/${a.slug}`}>
            <Form academy={a} />
          </Page>
        ) : (
          <Navigate to={`/academia/${a.slug}`} replace />
        )
      }
    </Loaded>
  );
}

export default function AcademyForm() {
  const t = useT();
  const { id } = useParams();
  if (id) return <Fix id={id} />;
  return (
    <Page title={t.findAcademy.register} back="/academia/buscar">
      <Form />
    </Page>
  );
}
