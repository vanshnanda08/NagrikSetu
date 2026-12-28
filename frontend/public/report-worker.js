/* No asset cache: this worker sends only reports the user explicitly queued. */
function store(action, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("civictrack-offline", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("drafts"); open.result.createObjectStore("outbox", { keyPath: "id" }); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("outbox", action === "all" ? "readonly" : "readwrite");
      const table = tx.objectStore("outbox");
      const request = action === "all" ? table.getAll() : table.put(value);
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
/**
 * `now`: the connection came back or somebody signed in, so do not sit out a wait
 * that only a lost connection or a missing sign-in caused. `userId`: who is signed in on the page that asked.
 */
async function send({ now = false, userId = null } = {}) {
  const jobs = await store("all");
  let retry = false;
  for (const job of jobs) {
    if (job.state !== "pending") continue;
    // Asking again cannot help until its own account is signed in.
    if (job.needsSignIn && !(now && userId === job.userId)) continue;
    if (job.nextAttempt > Date.now() && !(now && (job.offline || job.needsSignIn))) { retry = true; continue; }
    try {
      if (!job.body.photoUrl) {
        if (!job.cloud || !job.preset || !job.blob) throw Object.assign(new Error("Photo upload is not configured. Your photo is still saved."), { permanent: true });
        const form = new FormData(); form.append("file", job.blob); form.append("upload_preset", job.preset);
        const upload = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(job.cloud)}/image/upload`, { method: "POST", body: form });
        if (!upload.ok) {
          // A refusal will be refused again; a busy or broken service may recover.
          const refused = upload.status >= 400 && upload.status < 500 && upload.status !== 408 && upload.status !== 429;
          throw Object.assign(new Error(refused ? "The photo service refused this photo." : "Photo upload failed; waiting to retry."), { permanent: refused });
        }
        const result = await upload.json();
        if (typeof result.secure_url !== "string") throw new Error("Photo service returned no URL.");
        job.body.photoUrl = result.secure_url;
        await store("put", job);
      }
      const submit = () => fetch("/api/offline-report", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: job.id, userId: job.userId, body: job.body }),
      });
      const response = self.navigator.locks ? await self.navigator.locks.request("ct-auth-cookie", submit) : await submit();
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const seconds = Number(response.headers.get("Retry-After"));
        throw Object.assign(new Error(result.detail || "The report could not be sent."), {
          needsSignIn: result.signIn === true,
          permanent: response.status >= 400 && response.status < 500 && response.status !== 429,
          retrySeconds: Number.isFinite(seconds) ? seconds : 0,
        });
      }
      job.state = "sent"; job.publicRef = result.publicRef; job.message = "Report sent.";
      // Remove photo and location from local storage once delivery is confirmed.
      job.blob = null; job.body = {}; job.offline = job.needsSignIn = false;
    } catch (error) {
      job.attempts++;
      // fetch() throws a TypeError, with browser wording, when there is no connection.
      job.offline = error instanceof TypeError;
      job.needsSignIn = error.needsSignIn === true;
      job.message = job.offline ? "No connection yet. It will be sent when you are back online."
        : job.needsSignIn ? "Sign in to the account that saved this report. It is then sent by itself."
        : error.message;
      const permanent = error.permanent && !job.needsSignIn;
      job.state = permanent ? "failed" : "pending";
      const wait = job.offline ? 30 : Math.max(error.retrySeconds || 0, Math.min(3600, 30 * 2 ** Math.min(job.attempts, 7)));
      job.nextAttempt = Date.now() + wait * 1000;
      retry ||= !permanent && !job.needsSignIn;
    }
    await store("put", job);
    // A page opened before this worker took over, or with a forced refresh, is "uncontrolled" but still needs the news.
    for (const client of await self.clients.matchAll({ includeUncontrolled: true })) client.postMessage("outbox-updated");
  }
  if (retry) throw new Error("Reports remain queued for retry.");
}
let active;
function drain(options) {
  // A round that started offline must not swallow the news that we are back.
  if (active) return options?.now ? active.catch(() => {}).then(() => drain(options)) : active;
  const run = () => send(options);
  active = (self.navigator.locks ? self.navigator.locks.request("ct-report-outbox", run) : run()).finally(() => { active = null; });
  return active;
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("sync", event => { if (event.tag === "ct-report-outbox") event.waitUntil(drain({ now: true })); });
self.addEventListener("message", event => {
  // A tab opened before an update still sends the plain word.
  const asked = event.data === "send-reports" ? {} : event.data?.type === "send-reports" ? event.data : null;
  if (asked) event.waitUntil(drain(asked).catch(() => {}));
});
