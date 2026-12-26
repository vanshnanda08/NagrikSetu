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

export function Button({ variant = "primary", type = "button", className = "", ...rest }: ButtonProps) {
  // Never a submit button by accident: a form's own button says type="submit".
  // A phone has no hover, so the press effect is the only sign that a tap worked.
  return <button type={type} data-variant={variant} className={`ui-button u-press ${className}`} {...rest} />;
}
