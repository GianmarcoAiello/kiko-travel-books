import { describe, expect, it, beforeEach } from "vitest";
import { cleanupUnreferencedArtifacts, configureCleanup, type CleanupArtifact, type CleanupPage } from "@/maintenance/cleanup-unreferenced-artifacts";

const now = new Date("2026-08-21T00:00:00.000Z");
const orphanArtifact: CleanupArtifact = {
  id: "orphan-expired-1",
  storageKey: "jobs/a/orphan",
  expiresAt: "2026-08-20T00:00:00.000Z",
  referenced: false,
  activeJob: false,
};
const artifacts: CleanupArtifact[] = [
  orphanArtifact,
  { id: "referenced-pdf", storageKey: "jobs/a/pdf", expiresAt: "2026-08-20T00:00:00.000Z", referenced: true, activeJob: false },
];

describe("artifact cleanup", () => {
  beforeEach(() => configureCleanup({
    catalog: { listExpired: async () => artifacts, get: async (id) => artifacts.find((item) => item.id === id) },
    blobStore: { delete: async () => undefined },
  }));

  it("deletes only unreferenced expired objects", async () => {
    const report = await cleanupUnreferencedArtifacts(now);
    expect(report.deleted).toEqual(["orphan-expired-1"]);
    expect(report.skipped).toContain("referenced-pdf");
  });

  it("fails closed for malformed expiry values", async () => {
    configureCleanup({
      catalog: { listExpired: async (): Promise<CleanupArtifact[]> => [{ ...orphanArtifact, expiresAt: "not-a-date" }], get: async (): Promise<CleanupArtifact> => ({ ...orphanArtifact, expiresAt: "not-a-date" }) },
      blobStore: { delete: async () => undefined },
    });
    await expect(cleanupUnreferencedArtifacts(now)).resolves.toMatchObject({ deleted: [], skipped: ["orphan-expired-1"] });
  });

  it("walks pages and reports deletion failures", async () => {
    const deleted: string[] = [];
    configureCleanup({
      catalog: {
        listExpired: async (): Promise<CleanupArtifact[]> => [],
        listExpiredPage: async (_now, { cursor }): Promise<CleanupPage> => cursor ? { artifacts: [] } : { artifacts: [orphanArtifact], nextCursor: "next" },
        claimForCleanup: async (id) => artifacts.find((item) => item.id === id),
        get: async () => undefined,
        markDeleted: async (id, _deletedAt): Promise<void> => { deleted.push(id); },
      },
      blobStore: { delete: async () => { throw new Error("storage unavailable"); } },
    });
    const report = await cleanupUnreferencedArtifacts(now, { pageSize: 1 });
    expect(report.deleted).toEqual([]);
    expect(report.errors).toEqual([{ artifactId: orphanArtifact.id, message: "storage unavailable" }]);
    expect(deleted).toEqual([]);
  });
});
