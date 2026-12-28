"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./auth";
import { offlineStore } from "./offlineStore";
import { EMPTY_REPORT, isDraft, withoutBlankDraft, type ComposedReport } from "./reportDraft";

/**
 * The report being composed, held above the composer screen.
 *
 * Blueprint §3.2 and §6: on a network failure the composed report is held and
 * the button reads "Retry submission" -- the photo is never discarded. Holding
 * it in a provider rather than in the page's own state is what makes that
 * survive a re-render, a route change and a back button, which is exactly when
 * a frustrated user on a bad connection is most likely to lose it.
 *
 * This is client state, not server state, so it is React state and not
 * TanStack Query. The distinction matters: a half-composed report is not a
 * cached copy of anything the server knows about.
 */

interface ComposerValue {
  hydrated: boolean;
  storageError: boolean;
  report: ComposedReport;
  /** The draft belongs to an account that is not signed in here, so its photo and text stay hidden. */
  locked: boolean;
  patch: (changes: Partial<ComposedReport>) => void;
  reset: () => void;
}

const ComposerContext = createContext<ComposerValue | null>(null);

export function ComposerProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [report, setReport] = useState<ComposedReport>(EMPTY_REPORT);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState(false);
  // The provider owns draft previews across route changes; replacing or
  // discarding the photo releases its old URL.
  useEffect(() => () => {
    if (report.photo) URL.revokeObjectURL(report.photo.previewUrl);
  }, [report.photo]);
  useEffect(() => {
    let live = true;
    offlineStore<ComposedReport | undefined>("drafts", "get", "report").then(saved => {
      if (!live || !saved) return;
      if (saved.photo) saved.photo.previewUrl = URL.createObjectURL(saved.photo.blob);
      setReport(withoutBlankDraft(saved));
    }).catch(() => { if (live) setStorageError(true); }).finally(() => { if (live) setHydrated(true); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    // A form nobody has filled in is not a draft, so nothing about it is stored.
    void (isDraft(report) ? offlineStore("drafts", "put", "report", report) : offlineStore("drafts", "delete", "report"))
      .catch(() => setStorageError(true));
  }, [report, hydrated]);

  /**
   * `patch` and `reset` are stable for the life of the provider.
   *
   * This is load-bearing, not tidiness. They were previously created inside the
   * `useMemo` keyed on `report`, so their identity changed every time the report
   * did. Any effect that both depended on `patch` and called it -- which the
   * composer's geolocation effect does -- became an infinite render loop: patch
   * changes report, report changes patch, the effect re-runs. The page rendered
   * fine and behaved correctly right up until it had to commit a navigation,
   * which it never got a quiet frame to do.
   *
   * Functional updates make the identity independent of `report`, so the
   * dependency is real and the loop is gone.
   */
  const patch = useCallback(
    (changes: Partial<ComposedReport>) => setReport((r) => withoutBlankDraft({ ...r, ...changes })),
    [],
  );
  const reset = useCallback(() => setReport(EMPTY_REPORT), []);

  const locked = Boolean(report.ownerId && report.ownerId !== session?.userId);
  const value = useMemo<ComposerValue>(
    () => ({ report, locked, patch, reset, hydrated, storageError }),
    [report, locked, patch, reset, hydrated, storageError],
  );

  return <ComposerContext.Provider value={value}>{children}</ComposerContext.Provider>;
}

export function useComposer(): ComposerValue {
  const ctx = useContext(ComposerContext);
  if (!ctx) throw new Error("useComposer must be used inside <ComposerProvider>");
  return ctx;
}
