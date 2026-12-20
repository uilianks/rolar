// How far each student is from the next stripe or belt, and the rule behind it: the classes each belt asks
// for since the last graduation. The app only tells who got there: a graduation is recorded on the
// student's page, by whoever graduates them.
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { useGraduation, useStudents } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { ADULT_BELTS, KIDS_BELTS, type Belt, type GraduationRules } from "@/shared/domain";
import { RankMeter } from "@/ui/academy-cards";
import { Avatar, BeltBar, Button, Loaded, Page, Stepper } from "@/ui/kit";

/** The classes each belt asks for; the staff change them here. */
function Rules({ id, rules }: { id: string; rules: GraduationRules }) {
  const t = useT();
  const [draft, setDraft] = useState(rules);
  const save = useSave(() => api(`/academies/${id}/graduation`, { method: "PUT", json: { rules: draft } }));
  const field = (belt: Belt) => (
    <Stepper
      key={belt}
      label={t.belt[belt]}
      value={draft[belt]}
      max={999}
      step={5}
      onChange={(classes) => {
        setDraft({ ...draft, [belt]: classes });
        save.reset();
      }}
    />
  );
  return (
    <section className="card" aria-labelledby="rules-title">
      <h2 id="rules-title">{t.graduation.rules}</h2>
      <p className="muted">{t.graduation.rulesHint}</p>
      <div className="cols-2">{ADULT_BELTS.map(field)}</div>
      <details className="more">
        <summary>{t.graduation.kidsBelts}</summary>
        <div className="cols-2">{KIDS_BELTS.map(field)}</div>
      </details>
      {save.error ? (
        <p className="form-error" role="alert">
          {errorText(save.error)}
        </p>
      ) : save.isSuccess ? (
        <p className="muted" role="status">
          {t.graduation.saved}
        </p>
      ) : null}
      <Button kind="ghost" busy={save.isPending} onClick={() => save.mutate()}>
        {t.graduation.save}
      </Button>
    </section>
  );
}

export default function Graduation() {
  const t = useT();
  const { id = "" } = useParams();
  const base = `/academia/${id}`;
  const students = useStudents(id);
  const graduation = useGraduation(id);
  return (
    <Page wide title={t.graduation.title} back={`${base}/alunos`}>
      <div className="split">
        <section className="stack" aria-labelledby="progress-title">
          <h2 id="progress-title">{t.graduation.students}</h2>
          <Loaded query={students}>
            {(list) => {
              // Closest to the next step first.
              const ranked = list.filter((s) => s.active && s.rankNeeded > 0).sort((x, y) => y.rankClasses / y.rankNeeded - x.rankClasses / x.rankNeeded || x.name.localeCompare(y.name));
              return ranked.length ? (
                <ul className="rows">
                  {ranked.map((s) => (
                    <li key={s.id}>
                      <Link to={`${base}/alunos/${s.id}`} className="row row-person">
                        <Avatar name={s.name} url={null} />
                        <span className="row-body">
                          <span className="row-title">{s.name}</span>
                          <BeltBar belt={s.belt} stripes={s.stripes} />
                          <RankMeter belt={s.belt} stripes={s.stripes} progress={{ classes: s.rankClasses, needed: s.rankNeeded }} />
                        </span>
                        <ChevronRight aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{t.graduation.nobody}</p>
              );
            }}
          </Loaded>
        </section>
        <Loaded query={graduation}>{(g) => <Rules id={id} rules={g.rules} />}</Loaded>
      </div>
    </Page>
  );
}
