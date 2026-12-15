import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";

import { useT } from "@/lib/i18n";

import { useTitle } from "./kit";

/** Public legal text (privacy policy, terms): readable without an account. */
export function LegalPage({ title, version, sections }: { title: string; version: string; sections: [string, string][] }) {
  const t = useT();
  useTitle(title);
  return (
    <article className="prose page">
      <header className="page-head">
        <Link to="/" className="icon-btn" aria-label={t.common.back}>
          <ArrowLeft aria-hidden />
        </Link>
        <h1>{title}</h1>
      </header>
      <p className="muted">{version}</p>
      {sections.map(([heading, body]) => (
        <section key={heading}>
          <h2>{heading}</h2>
          <p>{body}</p>
        </section>
      ))}
    </article>
  );
}
