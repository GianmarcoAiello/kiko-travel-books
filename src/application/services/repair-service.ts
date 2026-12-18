import type { ValidationReport } from "@/domain/contracts";
import { createRepairPlan, type RepairContext, type RepairPlan } from "@/validation/repair-policy";

export type RepairServiceOptions = RepairContext & { maxAttempts: number; maxElapsedMs: number; maxCost: number };

/** Application boundary for bounded validation repair decisions. */
export class RepairService {
  constructor(private readonly limits: Pick<RepairServiceOptions, "maxAttempts" | "maxElapsedMs" | "maxCost"> = { maxAttempts: 3, maxElapsedMs: 120_000, maxCost: 1 }) {}
  plan(report: ValidationReport, context: Omit<RepairContext, "maxAttempts" | "maxElapsedMs" | "maxCost">): RepairPlan {
    return createRepairPlan(report, { ...this.limits, ...context });
  }
  canRepair(plan: RepairPlan): boolean {
    return plan.action !== "validation-exhausted" && plan.action !== "rerender" && plan.affectedArtifactIds.length > 0;
  }
}
