import type { ReactNode } from "react";

/**
 * One view of a page whose views are switched by `SectionTabs`. On a laptop it
 * takes the height that is left; anything longer than that scrolls inside it.
 */
export function TabPanel({ prefix, id, children }: { prefix: string; id: string; children: ReactNode }) {
  return <div className="workspace-scroll" id={`${prefix}-panel-${id}`} role="tabpanel" aria-labelledby={`${prefix}-tab-${id}`} tabIndex={0}>{children}</div>;
}
