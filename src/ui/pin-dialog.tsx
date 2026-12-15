// Asks for the four-digit PIN of the students' roll call: staff choose it when they hand the device
// over (pages/roll-call.tsx) and give it to take the device back (pages/kiosk.tsx).
import { useState } from "react";

import { errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";

import { Confirm, Field } from "./kit";

export function PinDialog({
  open,
  title,
  text,
  confirmLabel,
  hidden,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  /** Dots instead of digits, for the PIN typed with the students around. */
  hidden?: boolean;
  busy?: boolean;
  error: unknown;
  onConfirm: (pin: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [pin, setPin] = useState("");
  const ready = pin.length === 4;
  // The field empties as the PIN goes: a wrong one is typed again from the start.
  const confirm = () => {
    onConfirm(pin);
    setPin("");
  };
  return (
    <Confirm
      open={open}
      title={title}
      text={text}
      confirmLabel={confirmLabel}
      kind="primary"
      busy={busy}
      disabled={!ready}
      onConfirm={confirm}
      onClose={() => {
        setPin("");
        onClose();
      }}
    >
      <Field label={t.kiosk.pin} error={error ? errorText(error) : null}>
        <input
          className={`input input-code${hidden ? " input-hidden" : ""}`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ready && !busy) confirm();
          }}
        />
      </Field>
    </Confirm>
  );
}
