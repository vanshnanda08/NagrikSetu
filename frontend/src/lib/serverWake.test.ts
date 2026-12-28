import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, request } from "./api";
import {
  isUnreachable,
  markAwake,
  markWaking,
  resetWake,
  retryDelay,
  shouldRetry,
  SLOW_FIRST_ANSWER_MS,
  WAKE_DELAYS_MS,
  wakeState,
} from "./serverWake";

const network = new TypeError("Failed to fetch");

beforeEach(resetWake);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a sleeping server", () => {
  it("is recognised by network failures and bare gateway errors", () => {
    expect(isUnreachable(network)).toBe(true);
    expect(isUnreachable(new ApiError(503, null))).toBe(true);
    expect(isUnreachable(new ApiError(429, null))).toBe(true);
  });

  it("is not confused with an answer from our own API", () => {
    expect(isUnreachable(new ApiError(429, { detail: "Too many reports." }))).toBe(false);
    expect(isUnreachable(new ApiError(500, null))).toBe(false);
    expect(isUnreachable(new ApiError(404, null))).toBe(false);
  });

  it("is retried through a cold start, then reported", () => {
    markWaking();
    WAKE_DELAYS_MS.forEach((delay, count) => {
      expect(shouldRetry(count, network)).toBe(true);
      expect(retryDelay(count, network)).toBe(delay);
    });
    expect(wakeState()).toBe("waking");
    expect(shouldRetry(WAKE_DELAYS_MS.length, network)).toBe(false);
    expect(wakeState()).toBe("unreachable");
  });

  it("gets one ordinary retry once the API has answered", () => {
    markAwake();
    expect(shouldRetry(0, network)).toBe(true);
    expect(shouldRetry(1, network)).toBe(false);
    markWaking();
    expect(wakeState()).toBe("ready");
  });
});

describe("request() reporting to the wake state", () => {
  beforeEach(() => vi.stubGlobal("window", {}));

  it("says waking when the first answer is slow, and ready when it lands", async () => {
    vi.useFakeTimers();
    let answer!: (r: Response) => void;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => { answer = resolve; }));
    const pending = request("/wards");
    vi.advanceTimersByTime(SLOW_FIRST_ANSWER_MS - 1);
    expect(wakeState()).toBe("idle");
    vi.advanceTimersByTime(1);
    expect(wakeState()).toBe("waking");
    answer(new Response("[]", { status: 200 }));
    await pending;
    expect(wakeState()).toBe("ready");
  });

  it("says waking when the first request fails outright", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(network));
    await expect(request("/wards")).rejects.toBe(network);
    expect(wakeState()).toBe("waking");
  });

  it("treats a refusal from Spring as proof that it is awake", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response(JSON.stringify({ detail: "No such ticket." }), { status: 404 })));
    await expect(request("/public/issues/x")).rejects.toBeInstanceOf(ApiError);
    expect(wakeState()).toBe("ready");
  });

  it("ignores a cancelled request", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new DOMException("Aborted", "AbortError")));
    await expect(request("/wards")).rejects.toThrow("Aborted");
    expect(wakeState()).toBe("idle");
  });
});
