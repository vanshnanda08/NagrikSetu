import { PageShell } from "./PageShell";
import { ScrollTabs } from "./ScrollTabs";
import type { NavigationLink } from "@/lib/navigation";
import type { ReactNode } from "react";

/** One workspace heading and navigation, with task-specific content below. */
export function WorkspaceShell({ title, links, current, children, className = "" }: {
  title: string; links: readonly NavigationLink[]; current: string; children: ReactNode; className?: string;
}) {
  // One view has nothing to switch to, so staff see no tab.
  const navigation = links.length > 1 && <ScrollTabs label={`${title} views`} links={links} current={current} />;
  return (
    <PageShell wide className={className}>
      <div className="workspace-titlebar"><h1 className="text-display">{title}</h1>{navigation}</div>
      {children}
    </PageShell>
  );
}
