import { describe, expect, it } from "vitest";
import { signDownloadReference, verifyDownloadReference } from "@/adapters/storage/protected-download";

const secret = "unit-test-download-secret";
const params = { jobId: "job-1", artifactId: "pdf-1", storageKey: "prod/user-a/job-1/pdf-1", exp: 1_750_000_000 };

describe("download reference signature", () => {
  it("verifies a signature it produced", () => expect(verifyDownloadReference(params, signDownloadReference(params, secret), secret)).toBe(true));
  it("is deterministic for identical inputs", () => expect(signDownloadReference(params, secret)).toBe(signDownloadReference({ ...params }, secret)));
  it("rejects a wrong secret", () => expect(verifyDownloadReference(params, signDownloadReference(params, secret), "other-secret")).toBe(false));
  it("rejects tampered fields", () => {
    const signature = signDownloadReference(params, secret);
    expect(verifyDownloadReference({ ...params, jobId: "job-2" }, signature, secret)).toBe(false);
    expect(verifyDownloadReference({ ...params, artifactId: "pdf-2" }, signature, secret)).toBe(false);
    expect(verifyDownloadReference({ ...params, storageKey: "prod/user-a/job-1/pdf-other" }, signature, secret)).toBe(false);
    expect(verifyDownloadReference({ ...params, exp: params.exp + 1 }, signature, secret)).toBe(false);
  });
  it("rejects malformed signatures without throwing", () => {
    const signature = signDownloadReference(params, secret);
    expect(verifyDownloadReference(params, "", secret)).toBe(false);
    expect(verifyDownloadReference(params, "not-hex", secret)).toBe(false);
    expect(verifyDownloadReference(params, signature.slice(0, 62), secret)).toBe(false);
  });
});
