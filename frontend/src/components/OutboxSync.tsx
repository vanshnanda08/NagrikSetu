"use client";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { wakeOutbox } from "@/lib/offlineStore";

/** Sends saved reports when the app opens, when the connection returns and when somebody signs in. */
export function OutboxSync() {
  const { session, initialising } = useAuth();
  const userId = session?.userId ?? null;
  useEffect(() => {
    if (initialising) return;
    const wake = (now: boolean) => { if (navigator.onLine) void wakeOutbox({ now, userId }).catch(() => {}); };
    wake(true);
    let retries: number[] = [];
    const online = () => {
      wake(true);
      // "online" can arrive before the network really answers.
      retries = [5_000, 20_000].map((ms) => window.setTimeout(() => wake(true), ms));
    };
    window.addEventListener("online", online);
    const timer = window.setInterval(() => wake(false), 60_000);
    return () => { window.removeEventListener("online", online); window.clearInterval(timer); retries.forEach(window.clearTimeout); };
  }, [userId, initialising]);
  return null;
}
