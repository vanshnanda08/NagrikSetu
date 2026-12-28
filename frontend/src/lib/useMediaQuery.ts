"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query matches. False on the server, so extras appear after load. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

/** Room for a map beside other content. Phones never download the map library for it. */
export const useRoomForMap = () => useMediaQuery("(min-width: 1024px)");
