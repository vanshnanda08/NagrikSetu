import { describe, expect, it, vi } from "vitest";

/** A fresh copy of the module is what another tab has. */
async function tab() {
  vi.resetModules();
  return import("./authChannel");
}

describe("signing in and out across tabs", () => {
  it("reaches the other tab and not the one that sent it", async () => {
    const [here, there] = [await tab(), await tab()];
    const own: (string | null)[] = [], other: (string | null)[] = [];
    const stop = [here.onOtherTab((id) => own.push(id)), there.onOtherTab((id) => other.push(id))];
    here.announce("citizen-1");
    here.announce(null);
    await vi.waitFor(() => expect(other).toEqual(["citizen-1", null]));
    expect(own).toEqual([]);
    stop.forEach((end) => end());
  });
});
