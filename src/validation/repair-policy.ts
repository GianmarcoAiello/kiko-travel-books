import type { ValidationReport } from "@/domain/contracts";

export type RepairAction = "regenerate-module" | "regenerate-asset" | "rerender" | "validation-exhausted";
export type RepairContext = {
  attempt: number;
  maxAttempts?: number;
  elapsedMs?: number;
  maxElapsedMs?: number;
  estimatedCost?: number;
  maxCost?: number;
  /** Artifacts available to the job; used to scope repairs to this job. */
  artifactIds?: string[];
  moduleArtifactId?: string;
  assetArtifactId?: string;
};
export type RepairPlan = {
  affectedArtifactIds: string[];
  action: RepairAction;
  reasonCodes: string[];
  attempt: number;
};

const exhausted = (context: RepairContext, reasons: string[]): RepairPlan => ({
  affectedArtifactIds: [], action: "validation-exhausted", reasonCodes: [...reasons, "validation-exhausted"], attempt: context.attempt,
});

const ASSET_VALIDATION_CODES = new Set([
  "unsupported-format", "invalid-dimensions", "insufficient-resolution", "insufficient-width", "insufficient-height",
  "file-too-large", "alpha-required",
]);
const isAssetRepairableCode = (code: string): boolean => code === "asset-reference" || code === "asset-invalid" || code === "ASSET_INVALID" || ASSET_VALIDATION_CODES.has(code) || code.startsWith("incompatible-");


export function createRepairPlan(report: ValidationReport, context: RepairContext): RepairPlan {
  const limits: string[] = [];
  if (context.attempt >= (context.maxAttempts ?? 3)) limits.push("repair-attempt-limit");
  if ((context.elapsedMs ?? 0) >= (context.maxElapsedMs ?? Number.POSITIVE_INFINITY)) limits.push("repair-time-limit");
  if ((context.estimatedCost ?? 0) >= (context.maxCost ?? Number.POSITIVE_INFINITY)) limits.push("repair-cost-limit");
  if (limits.length || report.status === "passed") return limits.length ? exhausted(context, limits) : { affectedArtifactIds: [], action: "rerender", reasonCodes: ["validation-passed"], attempt: context.attempt };

  const errors = report.issues.filter(issue => issue.severity === "error");
  const overflow = errors.find(issue => issue.code === "page-overflow") ?? report.issues.find(issue => issue.code === "page-overflow");
  if (overflow) {
    if (context.moduleArtifactId) return { affectedArtifactIds: [context.moduleArtifactId], action: "regenerate-module", reasonCodes: [overflow.code], attempt: context.attempt };
    return exhausted(context, [overflow.code, "module-target-missing"]);
  }
  const asset = errors.find(issue => isAssetRepairableCode(issue.code));
  if (asset && context.assetArtifactId) return { affectedArtifactIds: [context.assetArtifactId], action: "regenerate-asset", reasonCodes: [asset.code], attempt: context.attempt };
  if (asset) return exhausted(context, [asset.code, "asset-target-missing"]);
  return { affectedArtifactIds: context.artifactIds ?? [], action: "rerender", reasonCodes: errors.map(issue => issue.code), attempt: context.attempt };
}
