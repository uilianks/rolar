// The academies that opened a public page (/a), for a visitor looking for one in their city. No account.
import { ChevronRight } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Link } from "react-router";

import { usePublicAcademies } from "@/lib/academy";
import { useT } from "@/lib/i18n";
import { Loaded, useTitle } from "@/ui/kit";

import { PublicFoot } from "./trial";

export default function PublicAcademies() {
  const t = useT();
  useTitle(t.trialPage.searchTitle);
  const [q, setQ] = useState("");
  const results = usePublicAcademies(useDeferredValue(q.trim()));
  return (
    <main className="public">
      <div className="page">
        <header className="public-head">
          <small>{t.trialPage.title}</small>
          <h1>{t.trialPage.searchTitle}</h1>
          <p className="muted">{t.trialPage.searchIntro}</p>
        </header>
        <input className="input" type="search" aria-label={t.trialPage.searchLabel} placeholder={t.trialPage.searchLabel} value={q} onChange={(e) => setQ(e.target.value)} />
        <Loaded query={results}>
          {(list) =>
            list.length ? (
              <ul className="menu">
                {list.map((a) => (
                  <li key={a.slug}>
                    <Link to={`/a/${a.slug}`}>
                      <span>{a.name}</span>
                      {a.city ? <small className="muted">{a.city}</small> : null}
                      <ChevronRight aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{t.trialPage.searchEmpty}</p>
            )
          }
        </Loaded>
        <PublicFoot />
      </div>
    </main>
  );
}
