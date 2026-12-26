"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { NavigationLink } from "@/lib/navigation";

/**
 * The main tabs of a workspace. On a phone they stay on one line that scrolls
 * sideways, and an arrow appears at whichever end has more tabs.
 *
 * The arrows only help a finger or a mouse. They are hidden from assistive
 * technology because Tab already reaches every link and scrolls it into view.
 */
export function ScrollTabs({ label, links, current }: { label: string; links: readonly NavigationLink[]; current: string }) {
  const nav = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  useEffect(() => {
    const el = nav.current;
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
    const el = nav.current;
    const tab = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && tab) el.scrollTo({ left: tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2, behavior: "instant" });
  }, [current]);

  const move = (direction: number) => nav.current?.scrollBy({ left: direction * nav.current.clientWidth * 0.7 });
  return (
    <div className="scroll-tabs">
      {more.start && <button type="button" className="scroll-tabs-more" data-end="start" tabIndex={-1} aria-hidden="true" onClick={() => move(-1)}><ChevronLeft size={20} /></button>}
      <nav ref={nav} aria-label={label} className="account-nav">
        {links.map(link => <Link key={link.href} href={link.href} aria-current={current === link.href ? "page" : undefined}>{link.label}</Link>)}
      </nav>
      {more.end && <button type="button" className="scroll-tabs-more" data-end="end" tabIndex={-1} aria-hidden="true" onClick={() => move(1)}><ChevronRight size={20} /></button>}
    </div>
  );
}
