import type { AssetRequirement, ValidationReport } from "@/domain/contracts";
export type AssetPrintConstraints = NonNullable<AssetRequirement["printConstraints"]>;
export type InspectableAsset = { contentType: string; width: number; height: number; resolutionDpi: number; hasAlpha: boolean; fileSizeBytes: number; kind?: string; ageBand?: string; outputKind?: string; styleVersion?: string; semanticSubject?: string };
export function validateAsset(asset: InspectableAsset, constraints?: AssetPrintConstraints, requirement?: AssetRequirement): ValidationReport {
  const issues = [] as ValidationReport["issues"];
  if (!/^image\/(png|jpeg|webp)$/.test(asset.contentType)) issues.push({ code: "unsupported-format", path: "contentType", message: "Asset format must be PNG, JPEG, or WebP", severity: "error" });
  if (asset.width <= 0 || asset.height <= 0) issues.push({ code: "invalid-dimensions", path: "dimensions", message: "Asset dimensions must be positive", severity: "error" });
  if (asset.resolutionDpi < (constraints?.minResolutionDpi ?? 150)) issues.push({ code: "insufficient-resolution", path: "resolutionDpi", message: "Asset resolution is below print requirements", severity: "error" });
  if (constraints?.minWidth !== undefined && asset.width < constraints.minWidth) issues.push({ code: "insufficient-width", path: "width", message: "Asset width is below print requirements", severity: "error" });
  if (constraints?.minHeight !== undefined && asset.height < constraints.minHeight) issues.push({ code: "insufficient-height", path: "height", message: "Asset height is below print requirements", severity: "error" });
  if (constraints?.maxFileSizeBytes !== undefined && asset.fileSizeBytes > constraints.maxFileSizeBytes) issues.push({ code: "file-too-large", path: "fileSizeBytes", message: "Asset exceeds file size limit", severity: "error" });
  if (constraints?.requiresAlpha && !asset.hasAlpha) issues.push({ code: "alpha-required", path: "hasAlpha", message: "Asset requires transparency", severity: "error" });
  for (const field of ["kind", "ageBand", "outputKind", "styleVersion", "semanticSubject"] as const) if (requirement?.[field] !== undefined && asset[field] !== requirement[field]) issues.push({ code: `incompatible-${field}`, path: field, message: `Asset ${field} does not match requirement`, severity: "error" });
  return { status: issues.length ? "failed" : "passed", issues };
}
