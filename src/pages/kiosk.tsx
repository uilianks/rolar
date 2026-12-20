// The students' screen, on a device staff handed over for one roll call (the API then answers its session
// nothing else: server/routes/kiosk.ts). A student types their name, or the four digits of their own
// check-in code, sees their name and belt, and confirms. Staff take the device back with the PIN and
// land on the sheet of that roll call.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Lock } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";

import type { Kiosk } from "@/lib/academy";
import { api, ApiError, errorText } from "@/lib/api";
import { dayLong } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { Avatar, BeltBar, Button, Loaded, useTitle } from "@/ui/kit";
import { PinDialog } from "@/ui/pin-dialog";

/** How many names fit above the keyboard of a tablet; more than that, and the student keeps typing. */
const SHOWN = 5;

/** "joão", "JOAO" and "Joao" are the same name to someone typing on a tablet. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Every word typed starts a word of the name: "ana l" finds Ana Lima, and "ana" does not find Mariana. */
function matches(name: string, typed: string) {
  const words = plain(name).split(/\s+/);
  return plain(typed).split(/\s+/).filter(Boolean).every((start) => words.some((word) => word.startsWith(start)));
}

function Roll({ students }: { students: Kiosk["students"] }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  /** The name of who has just confirmed, while the screen says so. */
  const [confirmed, setConfirmed] = useState<string | null>(null);
  /** Told only to a student who typed their own code, where the owner chose so: a fee of theirs is late. */
  const [feeLate, setFeeLate] = useState(false);
  const { mutate, reset, error, isPending } = useSave((studentId: string) => api("/kiosk/check-in", { json: { studentId } }));
  // Four digits are a code, looked up on the server: the codes never come to this screen.
  const code = /^\d{4}$/.test(typed.trim()) ? typed.trim() : null;
  const { mutate: lookUp, reset: resetLookUp, error: codeError, isPending: lookingUp } = useMutation({
    mutationFn: (code: string) => api<{ studentId: string; feeLate: boolean }>("/kiosk/code", { json: { code } }),
    onSuccess: (found) => {
      setPickedId(found.studentId);
      setFeeLate(found.feeLate);
    },
  });
  const picked = students.find((s) => s.id === pickedId);
  const startOver = () => {
    setTyped("");
    setPickedId(null);
    setConfirmed(null);
    setFeeLate(false);
    reset();
    resetLookUp();
  };
  const useCode = (e: FormEvent) => {
    e.preventDefault();
    if (code) lookUp(code);
  };

  // The screen goes back to the empty search by itself: soon after a confirmation, and after a while with a
  // name half typed or picked and left there, which the next student could confirm by mistake.
  useEffect(() => {
    if (!typed && !pickedId && !confirmed) return;
    const timer = setTimeout(
      () => {
        setTyped("");
        setPickedId(null);
        setConfirmed(null);
        setFeeLate(false);
        reset();
        resetLookUp();
      },
      // A word about a fee takes longer to read than "have a good class".
      confirmed ? (feeLate ? 10_000 : 4_000) : 30_000,
    );
    return () => clearTimeout(timer);
  }, [typed, pickedId, confirmed, feeLate, reset, resetLookUp]);
  const feeNotice = feeLate ? (
    <p className="notice" role="status">
      {t.kiosk.feeLate}
    </p>
  ) : null;

  if (confirmed) {
    return (
      <div className="kiosk-card" role="status">
        <span className="kiosk-done">
          <Check aria-hidden />
        </span>
        <h1>{t.kiosk.done}</h1>
        <p>{t.kiosk.goodTraining(confirmed.split(/\s+/)[0])}</p>
        {feeNotice}
        <Button kind="ghost" onClick={startOver}>
          {t.kiosk.next}
        </Button>
      </div>
    );
  }

  if (picked) {
    return (
      <div className="kiosk-card">
        <Avatar name={picked.name} url={null} size={72} />
        <h1>{picked.name}</h1>
        <BeltBar belt={picked.belt} stripes={picked.stripes} />
        {/* The belt in words too, for whoever does not read it from the drawing (which carries the label). */}
        <p className="muted" aria-hidden>
          {t.kit.belt(t.belt[picked.belt], picked.stripes)}
        </p>
        {error ? (
          <p className="form-error" role="alert">
            {errorText(error)}
          </p>
        ) : null}
        {picked.present ? (
          <>
            <p className="kiosk-ok" role="status">
              <Check aria-hidden /> {t.kiosk.already}
            </p>
            {feeNotice}
            <Button big onClick={startOver}>
              {t.common.back}
            </Button>
          </>
        ) : (
          <>
            <Button big icon={Check} busy={isPending} onClick={() => mutate(picked.id, { onSuccess: () => setConfirmed(picked.name) })}>
              {t.kiosk.confirm}
            </Button>
            <Button kind="ghost" onClick={startOver}>
              {t.kiosk.notMe}
            </Button>
          </>
        )}
      </div>
    );
  }

  // Names only show from the second letter on: the roll is not a list to browse.
  const found = !code && typed.trim().length >= 2 ? students.filter((s) => matches(s.name, typed)) : null;
  return (
    <>
      <form className="kiosk-ask" onSubmit={useCode}>
        <h1 id="kiosk-title">{t.kiosk.title}</h1>
        <input
          className="input kiosk-search"
          type="search"
          autoFocus
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="search"
          aria-labelledby="kiosk-title"
          placeholder={t.kiosk.search}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            resetLookUp();
          }}
        />
        {code ? (
          <Button type="submit" big busy={lookingUp}>
            {t.kiosk.useCode}
          </Button>
        ) : null}
      </form>
      <div className="kiosk-found" aria-live="polite">
        {code ? (
          codeError ? (
            <p className="form-error" role="alert">
              {errorText(codeError)}
            </p>
          ) : null
        ) : !found ? (
          <ol className="kiosk-steps">
            {t.kiosk.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        ) : found.length ? (
          <ul className="rows">
            {found.slice(0, SHOWN).map((s) => (
              <li key={s.id}>
                <button type="button" className="row row-person kiosk-name" onClick={() => setPickedId(s.id)}>
                  <Avatar name={s.name} url={null} size={48} />
                  <span className="row-body">
                    <span className="row-title">{s.name}</span>
                    <BeltBar belt={s.belt} stripes={s.stripes} />
                  </span>
                  {s.present ? <Check className="kiosk-ok" role="img" aria-label={t.kiosk.already} /> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t.kiosk.notFound}</p>
        )}
        {found && found.length > SHOWN ? <p className="muted">{t.kiosk.more}</p> : null}
      </div>
    </>
  );
}

export default function KioskPage() {
  const t = useT();
  const navigate = useNavigate();
  const client = useQueryClient();
  const today = useToday();
  // Read again every half minute: someone the coach has just put on the roll finds their name.
  const kiosk = useQuery({ queryKey: ["kiosk"], queryFn: () => api<Kiosk>("/kiosk"), refetchInterval: 30_000 });
  const [ending, setEnding] = useState(false);
  const k = kiosk.data;
  // Everything read before the hand-over is forgotten on the way out, and nothing is read again from this
  // screen: staff land on the sheet of this roll call, which opens with the names the students confirmed.
  const leave = (to: string) => {
    client.clear();
    return navigate(to, { replace: true });
  };
  const end = useMutation({
    mutationFn: async (pin: string) => {
      await api("/kiosk/unlock", { json: { pin } });
      await leave(k ? `/academia/${k.academy.slug}/chamada/${k.class.id}/${k.date}` : "/");
    },
    // Too many wrong PINs ended the session: the way out is the login.
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) void leave("/");
    },
  });
  useTitle(t.kiosk.title);

  // Not handed over (any more), or no session left: this address has nothing to show.
  if (kiosk.error instanceof ApiError && (kiosk.error.status === 401 || kiosk.error.status === 404)) return <Navigate to="/" replace />;

  return (
    <div className="kiosk">
      <header className="kiosk-head">
        <div>
          <strong>{k?.academy.name ?? "Rolar"}</strong>
          {k ? (
            <span>
              {k.class.title} · {dayLong(k.date)} · {k.class.startTime}
            </span>
          ) : null}
        </div>
        {k ? <b>{t.kiosk.presentCount(k.students.filter((s) => s.present).length)}</b> : null}
        <Button kind="quiet" icon={Lock} onClick={() => setEnding(true)}>
          {t.kiosk.end}
        </Button>
      </header>
      <main className="kiosk-main">
        <Loaded query={kiosk}>
          {(data) =>
            // A roll call left open overnight takes no names for yesterday's class.
            // shortcut: left open from one class to the next on the same day it still takes names for the first; close it at the class's end if that happens.
            data.date === today ? (
              <Roll students={data.students} />
            ) : (
              <div className="kiosk-card" role="status">
                <h1>{t.kiosk.closed}</h1>
                <p>{t.kiosk.closedText(dayLong(data.date))}</p>
              </div>
            )
          }
        </Loaded>
      </main>
      <PinDialog
        open={ending}
        hidden
        title={t.kiosk.endTitle}
        text={t.kiosk.endText}
        confirmLabel={t.kiosk.end}
        busy={end.isPending}
        error={end.error}
        onConfirm={(pin) => end.mutate(pin)}
        onClose={() => {
          setEnding(false);
          end.reset();
        }}
      />
    </div>
  );
}
