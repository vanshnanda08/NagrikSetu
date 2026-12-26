"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { NavigationLink } from "@/lib/navigation";

/**
 * Keeps a row of tabs on one line on a phone. The row scrolls sideways, and an
 * arrow appears at whichever end has more tabs. `current` brings the chosen
 * tab back into view when it changes.
 *
 * The arrows only help a finger or a mouse. They are hidden from assistive
 * technology because the keyboard already reaches every tab and scrolls to it.
 */
export function ScrollRow({ current, children }: { current: string; children: ReactNode }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });
  const row = () => wrapper.current?.querySelector<HTMLElement>(":scope > :is(nav, [role=tablist])");

  useEffect(() => {
    const el = row();
    if (!el) return;
    const measure = () => {
      const start = el.scrollLeft > 4;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMore(m => (m.start === start && m.end === end ? m : { start, end }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => { observer.disconnect(); el.removeEventListener("scroll", measure); };
  }, []);

  // Arriving on the last tab must not show a row that starts at the first.
  useEffect(() => {
    const el = row();
    const tab = el?.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
    if (el && tab) el.scrollTo({ left: tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2, behavior: "instant" });
  }, [current]);

  const move = (direction: number) => { const el = row(); el?.scrollBy({ left: direction * el.clientWidth * 0.7 }); };
  return (
    <div ref={wrapper} className="scroll-tabs">
      {more.start && <button type="button" className="scroll-tabs-more" data-end="start" tabIndex={-1} aria-hidden="true" onClick={() => move(-1)}><ChevronLeft size={20} /></button>}
      {children}
      {more.end && <button type="button" className="scroll-tabs-more" data-end="end" tabIndex={-1} aria-hidden="true" onClick={() => move(1)}><ChevronRight size={20} /></button>}
    </div>
  );
}

/** The main tabs of a workspace, which are links. */
export function ScrollTabs({ label, links, current }: { label: string; links: readonly NavigationLink[]; current: string }) {
  return (
    <ScrollRow current={current}>
      <nav aria-label={label} className="account-nav">
        {links.map(link => <Link key={link.href} href={link.href} aria-current={current === link.href ? "page" : undefined}>{link.label}</Link>)}
      </nav>
    </ScrollRow>
  );
}
