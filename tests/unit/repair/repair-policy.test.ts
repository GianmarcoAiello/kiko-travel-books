import { describe, expect, it } from "vitest";
import { createRepairPlan } from "@/validation/repair-policy";
import type { ValidationReport } from "@/domain/contracts";

const report = (code: string, severity: "error" | "warning" = "error"): ValidationReport => ({ status: "needs-revision", issues: [{ code, path: "document", message: code, severity }] });

describe("bounded repair policy", () => {
  it("regenerates only the overflowed module", () => {
    const plan = createRepairPlan(report("page-overflow", "warning"), { attempt: 1, moduleArtifactId: "content-b" });
    expect(plan).toMatchObject({ action: "regenerate-module", affectedArtifactIds: ["content-b"], reasonCodes: ["page-overflow"] });
  });
  it("stops at attempt, time, and cost limits", () => {
    for (const context of [{ attempt: 3 }, { attempt: 0, elapsedMs: 100, maxElapsedMs: 100 }, { attempt: 0, estimatedCost: 2, maxCost: 2 }]) {
      const plan = createRepairPlan(report("page-overflow"), context);
      expect(plan.action).toBe("validation-exhausted");
      expect(plan.reasonCodes).toContain("validation-exhausted");
    }
  });
  it("regenerates an asset for every AssetValidator failure code", () => {
    const codes = ["unsupported-format", "invalid-dimensions", "insufficient-resolution", "insufficient-width", "insufficient-height", "file-too-large", "alpha-required", "incompatible-kind", "ASSET_INVALID"];
    for (const code of codes) {
      expect(createRepairPlan(report(code), { attempt: 0, assetArtifactId: "asset-b" })).toMatchObject({ action: "regenerate-asset", affectedArtifactIds: ["asset-b"], reasonCodes: [code] });
    }
  });
  it("leaves asset failures unrepairable without an asset target", () => {
    const plan = createRepairPlan(report("ASSET_INVALID"), { attempt: 0 });
    expect(plan).toMatchObject({ action: "validation-exhausted", affectedArtifactIds: [] });
    expect(plan.reasonCodes).toContain("asset-target-missing");
  });
  it("does not repair a deterministic passing report", () => {
    const plan = createRepairPlan({ status: "passed", issues: [] }, { attempt: 0 });
    expect(plan.affectedArtifactIds).toEqual([]);
    expect(plan.action).toBe("rerender");
  });
  it("rejects an error with no repair target", () => {
    const plan = createRepairPlan(report("page-overflow"), { attempt: 0 });
    expect(plan.affectedArtifactIds).toEqual([]);
    expect(plan.action).toBe("validation-exhausted");
    expect(plan.reasonCodes).toContain("module-target-missing");
  });
  it("does not claim a passing plan can be repaired", async () => {
    const { RepairService } = await import("@/application/services/repair-service");
    expect(new RepairService().canRepair(createRepairPlan({ status: "passed", issues: [] }, { attempt: 0 }))).toBe(false);
  });
});
