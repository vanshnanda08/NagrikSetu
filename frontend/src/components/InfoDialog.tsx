"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button";

/** A text button that opens extra reading in a dialog, so it does not push the page down. */
export function InfoDialog({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  return <>
    <Button type="button" variant="link" aria-haspopup="dialog" onClick={() => { setOpen(true); dialog.current?.showModal(); }}>{label}</Button>
    <dialog ref={dialog} className="ct-dialog" aria-labelledby={title} onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="auth-panel info-dialog" data-wide={wide || undefined}>
        <div className="info-dialog-heading">
          <h2 id={title} className="text-heading">{label}</h2>
          <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>Close</Button>
        </div>
        {open && children}
      </div>
    </dialog>
  </>;
}
