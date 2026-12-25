import Link from "next/link";
import { PageShell } from "./PageShell";
import type { NavigationLink } from "@/lib/navigation";
import type { ReactNode } from "react";

/** One workspace heading and navigation, with task-specific content below. */
export function WorkspaceShell({ title, links, current, children, className = "", compactHeader = true }: {
  title: string; links: readonly NavigationLink[]; current: string; children: ReactNode; className?: string; compactHeader?: boolean;
}) {
  const heading = <h1 className="text-display">{title}</h1>;
  // One view has nothing to switch to, so staff see no tab.
  const navigation = links.length > 1 && <nav aria-label={`${title} views`} className="account-nav">
    {links.map(link => <Link key={link.href} href={link.href} aria-current={current === link.href ? "page" : undefined}>{link.label}</Link>)}
  </nav>;
  return (
    <PageShell wide className={className}>
      {compactHeader ? <div className="workspace-titlebar">{heading}{navigation}</div> : <>{heading}{navigation}</>}
      {children}
    </PageShell>
  );
}
