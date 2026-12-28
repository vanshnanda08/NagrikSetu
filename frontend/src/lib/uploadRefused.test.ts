import { afterEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the browser's upload: it answers with the status the test names, or fails like a lost connection. */
function photoService(status: number | "offline") {
  vi.stubGlobal("XMLHttpRequest", class {
    upload = { addEventListener() {} };
    status = 0;
    responseText = "{}";
    private handlers: Record<string, () => void> = {};
    open() {}
    addEventListener(name: string, handler: () => void) { this.handlers[name] = handler; }
    send() {
      if (status !== "offline") this.status = status;
      queueMicrotask(() => this.handlers[status === "offline" ? "error" : "load"]());
    }
  });
}

async function load() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "test");
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET", "test");
  vi.stubGlobal("FormData", class { append() {} });
  return import("./uploadPhoto");
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("a failed photo upload", () => {
  it("is a refusal when the photo service answered", async () => {
    photoService(500);
    const { uploadPhoto, PhotoRefusedError } = await load();
    await expect(uploadPhoto({} as Blob)).rejects.toBeInstanceOf(PhotoRefusedError);
  });

  it("is not a refusal when the connection was lost, so the report may be kept for later", async () => {
    photoService("offline");
    const { uploadPhoto, PhotoRefusedError } = await load();
    const error = await uploadPhoto({} as Blob).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PhotoRefusedError);
  });
});
