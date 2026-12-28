import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../public/report-worker.js"), "utf8");

/** Runs the background sender once over one queued report, with a photo service that answers `status`. */
async function sendWithPhotoAnswer(status: number) {
  const job = { id: "1", state: "pending", body: {}, blob: {}, cloud: "c", preset: "p", nextAttempt: 0, attempts: 0 } as Record<string, unknown>;
  const later = (run: () => void) => { queueMicrotask(run); };
  const indexedDB = {
    open() {
      const open: Record<string, unknown> & { onsuccess?: () => void } = {};
      open.result = {
        close() {},
        transaction() {
          const tx: { objectStore?: unknown; oncomplete?: () => void } = {};
          const done = (result: unknown) => { later(() => tx.oncomplete?.()); return { result }; };
          tx.objectStore = () => ({ getAll: () => done([job]), put: () => done(undefined) });
          return tx;
        },
      };
      later(() => open.onsuccess?.());
      return open;
    },
  };
  const handlers: Record<string, (event: unknown) => void> = {};
  const self = {
    addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    clients: { matchAll: async () => [] },
    navigator: {},
  };
  const fetch = async () => ({ ok: false, status });
  class Form { append() {} }
  new Function("self", "indexedDB", "fetch", "FormData", source)(self, indexedDB, fetch, Form);
  let work: Promise<unknown> = Promise.resolve();
  handlers.message({ data: "send-reports", waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  return job;
}

describe("the background sender and a photo that is not taken", () => {
  it("stops retrying when the photo service refuses it", async () => {
    expect((await sendWithPhotoAnswer(400)).state).toBe("failed");
  });

  it("tries again when the photo service is busy or broken", async () => {
    expect((await sendWithPhotoAnswer(429)).state).toBe("pending");
    expect((await sendWithPhotoAnswer(503)).state).toBe("pending");
  });
});
