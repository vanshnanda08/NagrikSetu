import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { readRefresh } from "./sessionRefresh";

describe("reading a refresh answer", () => {
  it("returns the renewed session", async () => {
    await expect(readRefresh(Response.json({ userId: "u1" }))).resolves.toEqual({ userId: "u1" });
  });
  it.each([204, 401, 403])("treats %i as signed out", async (status) => {
    await expect(readRefresh(new Response(null, { status }))).resolves.toBeNull();
  });
  it.each([429, 500, 503])("treats %i as an outage, not a sign-out", async (status) => {
    await expect(readRefresh(new Response(null, { status }))).rejects.toBeInstanceOf(ApiError);
  });
});
