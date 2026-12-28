"use client";

import "./report.css";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { offlineStore, queueReport } from "@/lib/offlineStore";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PageShell } from "@/components/PageShell";
import { PhotoUploader } from "@/components/PhotoUploader";
import { UploadProgress } from "@/components/UploadProgress";
import { Button } from "@/components/Button";
import { MapCanvas } from "@/components/MapCanvas";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { useCategories } from "@/lib/queries";
import { useComposer } from "@/lib/composer";
import {
  afterNothingSent, attemptIdentity, awayLabel, distanceM, isClearRefusal, isDraft, mayHaveArrived, placeCheck, savedPlace,
} from "@/lib/reportDraft";
import { useAuth } from "@/lib/auth";
import { useGeolocation } from "@/lib/useGeolocation";
import { deviceId } from "@/lib/deviceId";
import { useOnline } from "@/lib/useOnline";
import { useRoomForMap } from "@/lib/useMediaQuery";
import { uploadPhoto, CLOUDINARY_CONFIGURED, PhotoRefusedError } from "@/lib/uploadPhoto";
import { ApiError } from "@/lib/api";
import { submitReport } from "@/lib/submitReport";
import { useSignIn } from "@/lib/signInDialog";
import { SERVICE_AREA_CENTER, SERVICE_AREA_ZOOM } from "@/lib/serviceArea";
import { fileSize, metres } from "@/lib/format";
import {
  composerSchema,
  ingestSchema,
  MANUAL_PIN_ACCURACY_M,
  MAX_ACCURACY_M,
  type ComposerValues,
} from "@/lib/schemas";

/** Close enough to recognise the street. */
const LOCATED_ZOOM = 17;

/**
 * Report composer (blueprint §3.2).
 *
 * A single form: desktop columns keep the photo, details, location and submit
 * action visible together; small screens use natural document flow.
 *
 * Validation is React Hook Form driven by the Zod schema in lib/schemas.ts
 * (blueprint §6). Every rule in that schema mirrors one the server already
 * enforces, so the schema is the single statement of what a valid report is —
 * rather than a handful of `if` statements scattered through a submit handler,
 * which is what this screen had before and which put the 150 m accuracy rule
 * three levels away from the sentence that explains it.
 *
 * The performance budget here is stricter than every other screen combined,
 * which is why a phone gets the map only when the pin has to be placed by hand:
 * `MapCanvas` is a dynamic ssr:false import, so on a phone's happy path Leaflet
 * is never downloaded. A wide window has the room, so it always shows the place
 * that will be sent, and a wrong fix can be seen and corrected.
 *
 * On a network failure NOTHING IS DISCARDED. The composed report lives in the
 * ComposerProvider above this screen, the photo stays compressed in memory, an
 * already-uploaded photo URL is remembered so a retry does not re-upload it,
 * and the button relabels to "Retry submission".
 */
export default function ReportComposerPage() {
  const { hydrated, locked } = useComposer();
  const { initialising } = useAuth();
  if (hydrated && !initialising && locked) return <LockedDraft />;
  return hydrated && !initialising ? <ReportComposerForm /> : <PageShell className="report-page"><LoadingState label="Restoring your draft" /></PageShell>;
}

/** Somebody else's draft: say that it exists, and show none of it. */
function LockedDraft() {
  const { reset } = useComposer();
  const { openSignIn } = useSignIn();
  const [asked, setAsked] = useState(false);
  return (
    <PageShell className="report-page">
      <h1 className="text-display">Report a problem</h1>
      <p className="mt-3 text-body">
        An unfinished report from another account is saved on this device. Sign in to that account to open it, or
        start a new report.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={() => openSignIn()}>Sign in</Button>
        {!asked && <Button variant="secondary" onClick={() => setAsked(true)}>Start a new report</Button>}
      </div>
      {asked && (
        <div className="mt-4" role="group" aria-label="Confirm starting a new report">
          <p className="text-body">This deletes the saved report and its photo from this device.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="danger" onClick={reset}>Delete it and start new</Button>
            <Button variant="secondary" onClick={() => setAsked(false)}>Keep it</Button>
          </div>
        </div>
      )}
    </PageShell>
  );
}

function ReportComposerForm() {
  const router = useRouter();
  const categories = useCategories();
  const { report, patch, reset, storageError } = useComposer();
  const { session, authed } = useAuth();
  const { openSignIn } = useSignIn();
  const { state: geo, locate } = useGeolocation();

  // A reopened draft was located where the problem is. The device may be
  // somewhere else by now, so a new fix must not silently replace it, and a
  // distant one makes the person choose before the report can be sent.
  const [saved] = useState(() => savedPlace(report));
  const [placeChoice, setPlaceChoice] = useState<"undecided" | "saved" | "new">(saved ? "undecided" : "new");
  const usingSaved = placeChoice !== "new";
  const place = placeCheck(saved, placeChoice !== "undecided", geo);
  const [placeAsked, setPlaceAsked] = useState(false);
  const placeQuestion = useRef<HTMLDivElement | null>(null);

  const [uploadFraction, setUploadFraction] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  // A validated report waiting for the connection to come back (blueprint §3.22).
  const [held, setHeld] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const online = useOnline();
  // The draft belongs to an account from the first thing added to it. Opening the
  // form is not enough: that used to lock out the next person on the device.
  const started = isDraft(report);
  useEffect(() => {
    if (started && session && report.ownerId === undefined) patch({ ownerId: session.userId });
  }, [started, session, report.ownerId, patch]);
  // The loaded form works offline; a different route may not be cached.
  // Keep the saved confirmation visible until navigation is possible again.
  useEffect(() => { if (held && online) router.push("/report/outbox"); }, [held, online, router]);

  const form = useForm<ComposerValues>({
    resolver: zodResolver(composerSchema),
    // Errors appear when a field is corrected rather than only on submit, so a
    // person who fixes their photo sees the error clear immediately.
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      categoryCode: report.categoryCode ?? "",
      lat: report.lat ?? undefined,
      lng: report.lng ?? undefined,
      accuracyM: report.accuracyM ?? undefined,
      manualPin: report.manualPin,
      description: report.description,
      landmark: report.landmark,
      hasPhoto: (report.photo != null || report.photoUrl != null) as true,
    },
  });

  const { register, handleSubmit, setValue, control, formState } = form;
  const errors = formState.errors;

  // `useWatch` rather than `watch()`: the latter returns a function the React
  // Compiler cannot memoise safely, and it re-renders the whole form on every
  // keystroke in any field. This subscribes to just these four values.
  const manualPin = useWatch({ control, name: "manualPin" });
  const lat = useWatch({ control, name: "lat" });
  const lng = useWatch({ control, name: "lng" });
  const accuracyM = useWatch({ control, name: "accuracyM" });
  const categoryCode = useWatch({ control, name: "categoryCode" });

  // The automatic fix feeds the form. A manual pin, once placed, wins: the
  // person overrode the device on purpose.
  useEffect(() => {
    if (geo.kind !== "ok" || manualPin || usingSaved) return;
    setValue("lat", geo.lat, { shouldValidate: false });
    setValue("lng", geo.lng, { shouldValidate: false });
    setValue("accuracyM", geo.accuracyM, { shouldValidate: false });
  }, [geo, manualPin, usingSaved, setValue]);

  // The location joins the draft once there is a draft. Opening the form saves
  // nothing. Safe to call because `patch` is stable -- see ComposerProvider. If
  // it were recreated on every report change this would loop forever.
  useEffect(() => {
    if (!started || lat == null || lng == null) return;
    patch({ lat, lng, accuracyM, manualPin });
  }, [started, lat, lng, accuracyM, manualPin, patch]);

  /**
   * Navigate once the report is in, from an effect rather than from inside the
   * submit handler.
   *
   * Calling `router.push` inside React Hook Form's `handleSubmit` does not
   * navigate: RHF flips `isSubmitting` back to false when the handler's promise
   * settles, and that state update on this page supersedes the pending
   * transition. The push ran, returned, and the URL never changed -- with the
   * report already created server-side, which is the worst version of this bug,
   * because the citizen would have resubmitted something that had succeeded.
   *
   * Driving it from an effect keyed on the reference means navigation happens
   * after the submit lifecycle is over. The router is an external system, which
   * is what effects are for.
   */
  useEffect(() => {
    if (submittedRef) router.push(`/report/success/${submittedRef}`);
  }, [submittedRef, router]);

  const staysAnonymous = report.ownerId === null && mayHaveArrived(report) && !formState.isSubmitting;
  const needsManualPin = !usingSaved &&
    (geo.kind === "too-imprecise" || geo.kind === "denied" || geo.kind === "unavailable");
  const roomForMap = useRoomForMap();
  const showMap = needsManualPin || manualPin || (roomForMap && lat != null && lng != null && place === "ok");

  function placePin(la: number, ln: number) {
    setPlaceChoice("new");
    setValue("manualPin", true);
    setValue("lat", la, { shouldValidate: true });
    setValue("lng", ln, { shouldValidate: true });
    setValue("accuracyM", MANUAL_PIN_ACCURACY_M, { shouldValidate: true });
  }

  function useCurrentPlace() {
    setPlaceChoice("new");
    setValue("manualPin", false);
    if (geo.kind !== "ok") locate();
  }

  async function submitValues(values: ComposerValues) {
    setFailed(null);
    if (place !== "ok") {
      setPlaceAsked(true);
      placeQuestion.current?.focus();
      return;
    }
    const { submissionId: id, ownerId } = attemptIdentity(report, session?.userId ?? null);
    patch({ submissionId: id, ownerId, resultUnknown: mayHaveArrived(report) });
    const queuedBody: Record<string, unknown> = {
      categoryCode: values.categoryCode, lat: values.lat, lng: values.lng,
      accuracyM: values.accuracyM, manualPin: values.manualPin,
      description: values.description || undefined, landmark: values.landmark || undefined,
      photoUrl: report.photoUrl, photoHash: report.photo?.perceptualHash,
      photoCapturedAt: report.photo?.capturedAt ?? null, deviceId: deviceId(),
    };
    const saveForBackgroundDelivery = () => queueReport({
      id, userId: ownerId, body: queuedBody,
      blob: report.photo?.blob ?? null,
      cloud: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? "",
      preset: process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET ?? "",
      createdAt: Date.now(), nextAttempt: 0, attempts: 0, state: "pending",
    });
    // No connection: hold the report -- photo, pin and details are already in
    // the ComposerProvider -- and send it when the browser reports it is back.
    if (!navigator.onLine) {
      try {
        await saveForBackgroundDelivery();
        setHeld(true); reset();
      } catch(error) { patch(afterNothingSent(report, ownerId)); setFailed(error instanceof Error ? error.message : "Could not save the report offline."); }
      return;
    }
    let sent = false;
    try {
      // A retry after a failed SUBMIT must not re-upload a photo that already
      // reached Cloudinary: it would cost the user their bandwidth twice and
      // leak an orphaned asset.
      let photoUrl = report.photoUrl;
      if (!photoUrl && report.photo) {
        setUploadFraction(0);
        photoUrl = (await uploadPhoto(report.photo.blob, setUploadFraction)).url;
        queuedBody.photoUrl = photoUrl;
        patch({ photoUrl });
      }
      setUploadFraction(null);

      // The real payload is validated too, now that the photo URL exists. The
      // composer schema could not check it: at that point the photo was a blob.
      const body = ingestSchema.parse({
        categoryCode: values.categoryCode,
        lat: values.lat,
        lng: values.lng,
        accuracyM: values.accuracyM,
        manualPin: values.manualPin,
        description: values.description || undefined,
        landmark: values.landmark || undefined,
        photoUrl,
        photoHash: report.photo?.perceptualHash,
        photoCapturedAt: report.photo?.capturedAt ?? null,
        deviceId: deviceId(),
      });

      // Recorded before sending: if this tab closes now, the answer is lost too.
      sent = true;
      patch({ resultUnknown: true });
      const result = await submitReport(body, id, ownerId, authed);

      try {
        window.sessionStorage.setItem(`ct:${result.publicRef}`, JSON.stringify(result));
      } catch {
        // Storage refused. The success screen refetches by reference instead.
      }
      setSubmittedRef(result.publicRef);
    } catch (e) {
      setUploadFraction(null);
      if (!(e instanceof ApiError) && !(e instanceof PhotoRefusedError)) {
        try {
          await saveForBackgroundDelivery();
          setHeld(true);
          reset();
          return;
        } catch {
          // The persistent draft remains the fallback if browser storage or
          // service-worker registration is unavailable.
        }
      }
      if (!sent || isClearRefusal(e)) patch(afterNothingSent(report, ownerId));
      setFailed(
        e instanceof ApiError
          ? (e.problem?.detail ?? "The report could not be sent.")
          : e instanceof PhotoRefusedError ? e.message : "The report could not be sent. Your connection may have dropped.",
      );
    }
  }

  /** In a small laptop window the fields scroll inside the page, so a message can be below what is shown. */
  function showHiddenProblem() {
    requestAnimationFrame(() => {
      const fields = formRef.current?.querySelector(".report-fields");
      if (!fields) return;
      const { top, bottom } = fields.getBoundingClientRect();
      const hidden = [...fields.querySelectorAll('[role="alert"]')].find((message) => {
        const box = message.getBoundingClientRect();
        return box.top < top || box.bottom > bottom;
      });
      hidden?.scrollIntoView({ block: "nearest" });
    });
  }

  if (held) return (
    <PageShell className="report-page">
      <h1 className="text-display">Report saved on this device</h1>
      <p className="mt-4 text-body" role="status">It will be sent when you are back online.</p>
      <p className="mt-3 text-dense text-ink-muted">Your photo, location and details stay on this device until then.</p>
      <Button disabled className="mt-4">Saved for delivery</Button>
    </PageShell>
  );

  return (
    <PageShell wide className="report-page">
      <div className="report-heading mb-6">
        <h1 className="text-display">Report a problem</h1>
        <p className="mt-3 text-body">Your draft stays on this device until you submit. <Link href="/report/outbox" className="underline">Saved reports</Link></p>
        {storageError && <p role="alert">Browser storage is unavailable. Keep this tab open to preserve your draft.</p>}
        {started && <Button type="button" variant="secondary" className="mt-3" onClick={async () => {
          if (!confirm("Discard this draft and its saved photo from this device?")) return;
          try { await offlineStore("drafts", "delete", "report"); window.location.reload(); }
          catch { setFailed("Could not clear browser storage. Please retry."); }
        }}>Discard draft</Button>}
      </div>

      {/* No action attribute and no server post: an event handler, per §6. */}
      <form ref={formRef} onSubmit={(event) => void handleSubmit(submitValues, showHiddenProblem)(event)} noValidate className="report-form">
        {/*
          `lat`, `lng`, `accuracyM`, `manualPin`, `hasPhoto` and `categoryCode`
          are form values with no visible control, so they are held in form
          state via setValue and are NOT registered to hidden inputs.

          An earlier version did register them, and it silently broke the whole
          submit: a DOM input stores strings, so `setValue("manualPin", true)`
          came back out as the string "true" and `z.boolean()` rejected it. The
          form then failed validation with no visible error, because the failing
          fields had no rendered control to attach a message to.
        */}
        <div className="report-fields grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12" tabIndex={0} role="region" aria-label="Photo, category and location fields">
            <section className="report-photo">
              <h2 className="text-heading mb-3">Photo</h2>
              <PhotoUploader
                value={report.photo}
                onChange={(img) => {
                  patch({ photo: img, photoUrl: null });
                  setValue("hasPhoto", (img != null) as true, { shouldValidate: formState.isSubmitted });
                }}
                error={errors.hasPhoto?.message}
              />
            </section>

            <section className="report-details">
              <h2 className="text-heading mb-3">Details</h2>
              
              {categories.isPending && (categories.fetchStatus === "paused"
                ? <p role="status" className="text-dense">The list of problem types cannot load without a connection. Reconnect to choose one.</p>
                : <LoadingState label="Loading categories" />)}
              {categories.isError && <ErrorState action="Loading categories" problem={(categories.error as ApiError)?.problem} onRetry={() => void categories.refetch()} />}
              {categories.data && (
                <label className="flex flex-col gap-1">
                  <span className="text-meta">What is the problem?</span>
                  <select
                    value={categoryCode || ""}
                    onChange={(event) => {
                      setValue("categoryCode", event.target.value, { shouldValidate: true });
                      patch({ categoryCode: event.target.value });
                    }}
                    aria-invalid={Boolean(errors.categoryCode)}
                    aria-describedby={errors.categoryCode ? "category-error" : undefined}
                    className="text-body"
                  >
                    <option value="" disabled>Choose a category</option>
                    {categories.data.map((category) => <option key={category.code} value={category.code}>{category.displayName}</option>)}
                  </select>
                </label>
              )}
              {errors.categoryCode && (
                <p id="category-error" className="mt-2 text-meta" style={{ color: "var(--st-breached)" }} role="alert">
                  {errors.categoryCode.message}
                </p>
              )}

            </section>
            <section className="report-location">
              <h2 className="text-heading mb-3">Location</h2>

              {place === "moved" && saved && geo.kind === "ok" && (
                <div ref={placeQuestion} tabIndex={-1} role="group" aria-label="Choose the location" className="mb-3">
                  <p className="text-dense" role="status">
                    <strong className="font-semibold">You are {awayLabel(distanceM(saved, geo))} from the place saved with this draft.</strong>{" "}
                    Choose which location to send.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <Button type="button" variant="secondary" onClick={() => setPlaceChoice("saved")}>Keep the saved location</Button>
                    <Button type="button" variant="secondary" onClick={useCurrentPlace}>Use where I am now</Button>
                  </div>
                </div>
              )}

              {place === "checking" && (
                <div ref={placeQuestion} tabIndex={-1} className="mb-3 text-dense" role="status">
                  Checking whether you have moved since you saved this draft.{" "}
                  <button type="button" className="ui-button" data-variant="link" onClick={() => setPlaceChoice("saved")}>
                    Keep the saved location
                  </button>
                </div>
              )}

              {usingSaved && place === "ok" && !manualPin && lat != null && lng != null && (
                <p className="mb-3 text-dense">
                  Using the location saved with your draft.{" "}
                  <button type="button" className="ui-button" data-variant="link" onClick={useCurrentPlace}>
                    Use where I am now
                  </button>{" "}
                  or{" "}
                  <button type="button" className="ui-button" data-variant="link" onClick={() => placePin(lat, lng)}>
                    adjust the pin
                  </button>
                </p>
              )}

              {!usingSaved && geo.kind === "locating" && <LoadingState label="Finding your location" />}

              {!usingSaved && geo.kind === "ok" && !manualPin && (
                <p className="mb-1 flex flex-wrap items-center gap-x-3 text-dense">
                  Located to within {metres(geo.accuracyM)}.
                  <button
                    type="button"
                    className="ui-button" data-variant="link"
                    onClick={() => placePin(geo.lat, geo.lng)}
                  >
                    Place the pin myself instead
                  </button>
                </p>
              )}

              {!usingSaved && geo.kind === "too-imprecise" && (
                <p className="mb-3 text-dense" style={{ color: "var(--st-breached)" }}>
                  GPS accuracy is {metres(geo.accuracyM)}. Place the pin on the map instead.
                </p>
              )}
              {!usingSaved && geo.kind === "denied" && (
                <p className="mb-3 text-dense" style={{ color: "var(--st-breached)" }}>
                  Location access is blocked for this site. Place the pin on the map instead.
                </p>
              )}
              {!usingSaved && geo.kind === "unavailable" && (
                <p className="mb-3 text-dense" style={{ color: "var(--st-breached)" }}>
                  Your device could not report a location. Place the pin on the map instead.
                </p>
              )}

              {showMap && (
                <div className="report-map-wrap">
                  <p className="text-meta text-ink-muted mb-3">
                    {needsManualPin || manualPin
                      ? "Tap the map where the problem is, or focus the map, use arrow keys to move and press Enter to place the pin at its centre."
                      : "Is the pin on the problem? If not, tap the right place on the map."}
                    {needsManualPin && ` Accuracy worse than ${MAX_ACCURACY_M} m is not precise enough for a crew to find it.`}
                  </p>
                  {manualPin && !needsManualPin && (
                    <button type="button" className="ui-button self-start" data-variant="link" onClick={useCurrentPlace}>
                      Use where I am now instead
                    </button>
                  )}
                  {/* Leaflet is downloaded only when this renders. */}
                  <div className="report-map rounded-2xl overflow-hidden border border-rule">
                    <MapCanvas
                      center={{ lat: lat ?? SERVICE_AREA_CENTER.lat, lng: lng ?? SERVICE_AREA_CENTER.lng }}
                      zoom={needsManualPin ? SERVICE_AREA_ZOOM : LOCATED_ZOOM}
                      preserveZoomOnCenterChange
                      height={240}
                      onPinPlace={placePin}
                      markers={
                        lat != null && lng != null
                          ? [{ id: "pin", lat, lng, kind: "issue" as const, selected: true, color: "var(--brand-primary)", label: "Your pin" }]
                          : []
                      }
                    />
                  </div>
                  {lat != null && lng != null && (
                    <p className="mt-2 text-meta text-ink-muted font-mono" role="status">
                      {lat.toFixed(5)}, {lng.toFixed(5)}
                    </p>
                  )}
                </div>
              )}

              {!usingSaved && geo.kind !== "ok" && !manualPin && (
                <p>
                  <button
                    type="button"
                    className="ui-button" data-variant="link"
                    onClick={locate}
                  >
                    Try locating me again
                  </button>
                </p>
              )}

              {(errors.lat || errors.lng || errors.accuracyM) && (
                <p className="mt-3 text-meta" style={{ color: "var(--st-breached)" }} role="alert">
                  {errors.accuracyM?.message ?? errors.lat?.message ?? errors.lng?.message}
                </p>
              )}
            </section>

            <section className="report-notes" tabIndex={0} role="region" aria-label="Additional report details">
              <div className="flex flex-col gap-4">
                <label className="flex flex-col gap-1">
                  <span className="text-meta">Landmark (optional)</span>
                  <span className="text-meta text-ink-muted">Helps a crew find the exact spot.</span>
                  <input
                    {...register("landmark", { onChange: (e) => patch({ landmark: e.target.value }) })}
                    maxLength={200}
                    placeholder="Near the bus stop"
                    className="bg-surface-raised border border-rule px-3 text-body"
                    style={{ minHeight: "var(--hit-min)", borderRadius: "var(--radius)" }}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-meta">Description (optional)</span>
                  <textarea
                    {...register("description", { onChange: (e) => patch({ description: e.target.value }) })}
                    maxLength={2000}
                    rows={2}
                    className="bg-surface-raised border border-rule px-3 py-2 text-body"
                    style={{ borderRadius: "var(--radius)" }}
                  />
                </label>
              </div>
            </section>
        </div>
            <section
              className="report-submit bg-surface-raised p-6 border border-rule flex flex-col gap-4"
            >
              {uploadFraction !== null && (
                <UploadProgress fraction={uploadFraction} />
              )}

              {failed && (
                <p className="text-meta" style={{ color: "var(--st-breached)" }} role="alert">
                  {failed} Nothing was lost — your photo and details are still here.
                </p>
              )}

              {placeAsked && place !== "ok" && (
                <p className="text-meta" style={{ color: "var(--st-breached)" }} role="alert">
                  {place === "moved" ? "Choose which location to send first." : "Still checking your location. Wait a moment, or keep the saved location."}
                </p>
              )}

              <p id="report-public-notice" className="report-public-notice text-dense">
                <strong>Your photo, location and description will be public.</strong>{" "}
                Please avoid faces, number plates and private details.
              </p>
              <Button type="submit" disabled={formState.isSubmitting} className="w-full" aria-describedby="report-public-notice">
                {formState.isSubmitting
                  ? "Sending…"
                  : failed
                    ? "Retry submission"
                    : report.photo
                      ? `Send report · ${fileSize(report.photo.bytes)}`
                      : "Send report"}
              </Button>

              {/* The one place report §12.6's limitation is surfaced to a citizen. */}
              {staysAnonymous && (
                <p className="text-meta text-ink-muted">
                  This report may already have been sent without an account. It stays anonymous, so that it is not counted twice.
                </p>
              )}
              {!session && !report.ownerId && !staysAnonymous && (
                <p className="text-meta text-ink-muted">
                  You are reporting anonymously. An anonymous report cannot be used to
                  confirm the fix later.{" "}
                  <button type="button" className="-my-3 py-3 underline text-ink" onClick={() => openSignIn()}>
                    Sign in first
                  </button>{" "}
                  if you want to be asked.
                </p>
              )}

              {!CLOUDINARY_CONFIGURED && (
                <p className="text-meta text-ink-muted">
                  Photo hosting is not configured, so a placeholder image URL is sent.
                  Submission still depends on the server’s photo verification settings.
                </p>
              )}
            </section>
      </form>
    </PageShell>
  );
}
