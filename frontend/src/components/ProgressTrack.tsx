import { ErrorState } from "./ErrorState";
import { StatusGlyph } from "./StatusRule";
import type { ApiError } from "@/lib/api";
import { absoluteDateTime, shortDate } from "@/lib/format";
import { progressTrack, type ProgressStop, type StopState } from "@/lib/progress";
import type { PublicHistoryEntry, PublicIssue } from "@/lib/types";

/** What a screen reader hears after each step's name. Sighted readers get the shape. */
const SPOKEN: Record<StopState, string> = {
  done: "done", current: "this is where it is now", ahead: "not reached yet", stopped: "started but not finished",
  unknown: "", unconfirmed: "not confirmed by citizens", ended: "the complaint ended here",
};

/** How far a complaint has come. The rules are in lib/progress.ts. */
export function ProgressTrack({ issue, history }: {
  issue: PublicIssue;
  history: { data?: PublicHistoryEntry[]; isError: boolean; error: unknown; refetch: () => unknown };
}) {
  if (!history.data) {
    return history.isError
      ? <ErrorState action="Loading the progress" problem={(history.error as ApiError)?.problem} onRetry={() => void history.refetch()} />
      : <div className="progress-card progress-loading" role="status"><span className="sr-only">Loading the progress…</span></div>;
  }
  const { stops, note } = progressTrack(issue, history.data);
  return (
    <section className="progress-card" aria-labelledby="progress-heading">
      <h2 id="progress-heading" className="sr-only">Progress</h2>
      <ol className="progress-track" data-long={stops.length > 6 || undefined}>
        {stops.map((stop, index) => <Stop key={stop.key} stop={stop} now={isNow(stops, index)} last={index === stops.length - 1} />)}
      </ol>
      {note && <p className="progress-note text-dense">{note}</p>}
    </section>
  );
}

/** The furthest step reached: the present one, the resolved one, or where it ended. */
function isNow(stops: ProgressStop[], index: number) {
  return stops[index].state !== "ahead" && (index === stops.length - 1 || stops[index + 1].state === "ahead");
}

function Stop({ stop, now, last }: { stop: ProgressStop; now: boolean; last: boolean }) {
  const { state } = stop;
  const ownColour = now || stop.key === "REOPENED" || stop.key === "RESOLVED";
  return (
    <li className="progress-stop" data-state={state} data-now={now || undefined} aria-current={now ? "step" : undefined}
      style={ownColour && state !== "ahead" ? { "--stop": stop.color } as React.CSSProperties : undefined}>
      <span className="progress-mark" aria-hidden="true">
        {state === "ahead" ? null
          : state === "unknown" || state === "unconfirmed" || state === "stopped" ? <span className="progress-dash" />
            : <StatusGlyph kind={state === "done" && stop.key !== "REOPENED" ? "check" : stop.glyph} color="currentColor" />}
      </span>
      {!last && <span className="progress-line" aria-hidden="true" />}
      <span className="progress-text">
        <span className="progress-label">{stop.label}</span>
        {SPOKEN[state] && <span className="sr-only">, {SPOKEN[state]}</span>}
        {stop.detail && <span className="progress-detail"><span className="sr-only">, </span>{stop.detail}</span>}
        {stop.at && <span className="progress-detail"><span className="sr-only">, </span><time dateTime={stop.at} title={absoluteDateTime(stop.at)}>{shortDate(stop.at)}</time></span>}
      </span>
    </li>
  );
}
