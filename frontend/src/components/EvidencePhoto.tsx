"use client";

import { useRef } from "react";
import { Photo } from "./Photo";

/**
 * A preview that opens the whole photo. The complaint page fills its frame, so
 * the edges can be cut there; the opened photo is never cropped.
 * `title` is the word above the caption, such as "Before". Leave the caption
 * out only where the text beside the photo already says the same.
 */
export function EvidencePhoto({ src, label, title, captioned = true }: { src: string | null | undefined; label: string; title?: string; captioned?: boolean }) {
  const name = title ? `${title}: ${label}` : label;
  const dialog = useRef<HTMLDialogElement>(null);
  return <figure className="evidence-photo">
    <button type="button" className="evidence-photo-open" aria-label={`Open the whole photo. ${name}`} onClick={() => dialog.current?.showModal()}>
      <Photo src={src} alt={name} width={160} height={120} />
    </button>
    {captioned && <figcaption className="text-meta text-ink-muted">{title && <strong>{title}</strong>}{label}</figcaption>}
    <dialog ref={dialog} className="evidence-dialog" aria-label={`${name}, full-size photo`} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="evidence-dialog-heading"><h2 className="text-heading">{name}</h2><button type="button" onClick={() => dialog.current?.close()}>Close photo</button></div>
      <Photo src={src} alt={name} width={1200} height={900} />
    </dialog>
  </figure>;
}
