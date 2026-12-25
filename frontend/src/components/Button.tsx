"use client";

import type { ButtonHTMLAttributes } from "react";

/**
 * primary: the one main action on a screen. secondary: everything beside it.
 * danger: cannot be undone. link: a small action that reads like a link.
 * The looks live in civic-interface.css, so a link can share them:
 * <Link className="ui-button" data-variant="secondary">.
 */
type Variant = "primary" | "secondary" | "danger" | "link";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export function Button({ variant = "primary", className = "", ...rest }: ButtonProps) {
  // A phone has no hover, so the press effect is the only sign that a tap worked.
  return <button data-variant={variant} className={`ui-button u-press ${className}`} {...rest} />;
}
