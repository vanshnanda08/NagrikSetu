"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";

/**
 * For an action that cannot be undone: the first press says what will happen,
 * the second one does it. The question replaces the button, so it is asked where
 * the person is already looking.
 */
export function ConfirmButton({ label, question, confirmLabel, busyLabel, busy = false, disabled = false, onConfirm }: {
  label: string; question: string; confirmLabel: string; busyLabel: string; busy?: boolean; disabled?: boolean; onConfirm: () => void;
}) {
  const [asked, setAsked] = useState(false);
  const cancel = useRef<HTMLDivElement>(null);
  const open = asked && !disabled;
  useEffect(() => { if (open) cancel.current?.querySelector("button")?.focus(); }, [open]);

  if (!open) return <Button variant="secondary" disabled={disabled || busy} onClick={() => setAsked(true)}>{busy ? busyLabel : label}</Button>;
  return (
    <div role="group" aria-label={question}>
      <p className="text-dense font-semibold">{question}</p>
      <div ref={cancel} className="mt-2 flex flex-wrap gap-3">
        <Button variant="secondary" disabled={busy} onClick={() => setAsked(false)}>Cancel</Button>
        <Button variant="danger" disabled={busy} onClick={onConfirm}>{busy ? busyLabel : confirmLabel}</Button>
      </div>
    </div>
  );
}
