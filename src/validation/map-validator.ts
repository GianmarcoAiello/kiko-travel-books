import type { MapBrief, ValidationIssue, ValidationReport } from "@/domain/contracts";
import { validateMapBrief as validateContractMapBrief } from "@/validation/contract-validators";

/** Validate the map contract, including its non-navigational product boundary. */
export function validateMapBrief(value: unknown): ValidationReport {
  const base = validateContractMapBrief(value);
  const issues: ValidationIssue[] = [...base.issues];
  if (typeof value === "object" && value !== null) {
    const dimensions = value as { width?: unknown; height?: unknown };
    for (const [name, dimension] of [["width", dimensions.width], ["height", dimensions.height]] as const) {
      if (dimension !== undefined && (typeof dimension !== "number" || !Number.isFinite(dimension) || dimension <= 0)) {
        issues.push({ code: "MAP_DIMENSION_INVALID", path: name, message: `${name} must be a finite positive number`, severity: "error" });
      }
    }
  }
  if (typeof value === "object" && value !== null && "navigationUse" in value && (value as { navigationUse?: unknown }).navigationUse !== false) {
    issues.push({ code: "MAP_NAVIGATION_UNSUPPORTED", path: "navigationUse", message: "MVP maps must be non-navigational", severity: "error" });
  }
  return {
    status: issues.some((item) => item.severity === "error") ? "failed" : issues.length ? "needs-revision" : "passed",
    issues,
  };
}

export function assertValidMapBrief(brief: MapBrief): void {
  const result = validateMapBrief(brief);
  if (result.status === "failed") throw new Error(`Invalid map brief: ${result.issues.map((item) => item.message).join("; ")}`);
}
