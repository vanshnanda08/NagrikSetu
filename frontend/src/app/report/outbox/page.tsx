"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/lib/auth";
import { useSignIn } from "@/lib/signInDialog";
import { offlineStore, wakeOutbox, type OfflineJob } from "@/lib/offlineStore";
import { absoluteDateTime } from "@/lib/format";

export default function OutboxPage() {
  const { session } = useAuth();
  const { openSignIn } = useSignIn();
  const [jobs, setJobs] = useState<OfflineJob[] | null>(null);
  const [error, setError] = useState("");
  async function reload() {
    try { setJobs(await offlineStore<OfflineJob[]>("outbox", "all")); setError(""); }
    catch { setError("This browser does not allow saving on the device."); }
  }
  useEffect(() => {
    void Promise.resolve().then(reload);
    const update = () => { void reload(); };
    navigator.serviceWorker?.addEventListener("message", update);
    return () => navigator.serviceWorker?.removeEventListener("message", update);
  }, []);
  return <PageShell>
    <h1 className="text-display">Saved reports</h1>
    <p className="mt-3 text-body">Reports made without a connection wait here, on this device. They are sent when you are back online and NagrikSetu is open.</p>
    {error && <p role="alert">{error}</p>}
    {jobs === null && !error && <p role="status" className="mt-4">Loading your saved reports…</p>}
    {jobs?.length === 0 && <EmptyState message="No reports are waiting on this device." actionLabel="Report a problem" actionHref="/report" />}
    <ul className="outbox-list mt-4 grid gap-4 list-none p-0" aria-live="polite">{jobs?.map(job => <li key={job.id} className="border-t border-rule pt-4">
      <h2 className="text-heading">{job.state === "sent" ? "Sent" : job.state === "failed" ? "Not sent" : job.needsSignIn ? "Waiting for you to sign in" : "Waiting to send"}</h2>
      <p className="mt-1 text-dense">{job.message ?? "Saved on this device."}</p>
      <p className="mt-1 text-meta text-ink-muted">Saved {absoluteDateTime(new Date(job.createdAt).toISOString())}</p>
      {job.publicRef && <Link className="underline" href={`/report/success/${job.publicRef}`}>{job.publicRef}</Link>}
      <div className="flex flex-wrap gap-3 mt-3">
        {job.needsSignIn && job.userId !== session?.userId && <Button onClick={() => openSignIn()}>Sign in</Button>}
        {job.state !== "sent" && !(job.needsSignIn && job.userId !== session?.userId) && <Button onClick={async () => {
          try { await offlineStore("outbox", "put",job.id,{ ...job,state:"pending",nextAttempt:0,needsSignIn:false }); await wakeOutbox({ now: true, userId: session?.userId ?? null }); await reload(); }
          catch(e) { setError(e instanceof Error ? e.message : "Could not retry."); }
        }}>Retry now</Button>}
        <Button variant="secondary" onClick={async () => {
          if (!confirm("Remove this report and its photo from this device? If it is being sent right now, it may still arrive.")) return;
          // Coordinate with the worker so an in-flight write cannot resurrect a deleted job.
          const remove = async () => { await offlineStore("outbox","delete",job.id); await reload(); };
          try { if (navigator.locks) await navigator.locks.request("ct-report-outbox",remove); else await remove(); }
          catch { setError("Could not remove the entry."); }
        }}>Remove</Button>
      </div>
    </li>)}</ul>
  </PageShell>;
}
