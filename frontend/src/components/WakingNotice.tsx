"use client";

import { useSyncExternalStore } from "react";
import { subscribeWake, wakeState } from "@/lib/serverWake";
import { useOnline } from "@/lib/useOnline";

/** Says that the free-tier server is starting, instead of leaving a silent spinner. */
export function WakingNotice() {
  const state = useSyncExternalStore(subscribeWake, wakeState, () => "idle" as const);
  const online = useOnline();
  if (!online || state !== "waking") return null;

  return (
    <div
      role="status"
      className="surface-card offline-notice fixed left-1/2 z-[900] flex items-start gap-3 px-5 py-3 text-dense"
    >
      <p className="m-0">
        <strong className="font-semibold">Starting the demo server.</strong> It sleeps when nobody
        is using it. This can take a minute or two, and the page will load by itself.
      </p>
    </div>
  );
}
