import { describe, expect, it } from "vitest";
import { redactForPublicEvent } from "@/observability/redaction";

describe("public event redaction", () => {
  it("removes prompts, credentials, and raw provider payloads", () => {
    expect(redactForPublicEvent({ prompt: "secret", apiKey: "secret", "access-token": "secret", status: "ok" })).toEqual({ status: "ok" });
  });

  it("redacts nested values and protects against cycles", () => {
    const value: Record<string, unknown> = { nested: { authorization: "token", ok: true } };
    value.self = value;
    expect(redactForPublicEvent(value)).toEqual({ nested: { ok: true }, self: "[Circular]" });
  });

  it("does not mistake shared acyclic references for cycles", () => {
    const shared = { ok: true };
    expect(redactForPublicEvent({ first: shared, second: shared })).toEqual({ first: shared, second: shared });
  });
});
