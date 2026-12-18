import type { ValidationIssue, ValidationReport } from "@/domain/contracts";
import type { RenderedDocument } from "@/pipeline/render-pipeline";

const report = (issues: ValidationIssue[]): ValidationReport => ({ status: issues.some((i) => i.severity === "error") ? "failed" : issues.length ? "needs-revision" : "passed", issues });
const issue = (code: string, message: string, severity: ValidationIssue["severity"] = "error"): ValidationIssue => ({ code, path: "document", message, severity });

export async function inspectPdf(document: RenderedDocument): Promise<ValidationReport> {
  const issues: ValidationIssue[] = [];
  const bytes = new TextDecoder().decode(document.pdfArtifact.bytes);
  if (!bytes.startsWith("%PDF-FAKE-")) issues.push(issue("pdf-integrity", "PDF bytes do not contain a recognized document header"));
  const pages = bytes.match(/\nPAGES:(\d+)\n/)?.[1];
  const size = bytes.match(/\nSIZE:(\d+)x(\d+)\n/);
  if (!pages || Number(pages) !== document.pageCount || document.pageCount < 1) issues.push(issue("page-count", "PDF page count is missing or inconsistent"));
  if (!size || Number(size[1]) !== 210 || Number(size[2]) !== 297 || document.widthMm !== 210 || document.heightMm !== 297) issues.push(issue("print-dimensions", "PDF must declare and use A4 dimensions (210x297mm)"));
  if (!bytes.includes("\nMAP-SVG:<svg") || !bytes.includes("</svg>")) issues.push(issue("map-embedding", "PDF must embed the composed map SVG"));
  const declaredAssets = bytes.match(/\nASSETS:(.*)\n/)?.[1]?.split(",").filter(Boolean) ?? [];
  if (declaredAssets.join(",") !== document.declaredAssetReferences.join(",")) issues.push(issue("asset-reference", "PDF asset references are missing or inconsistent"));
  if (document.overflow) issues.push(issue("page-overflow", "Rendered content exceeds the configured page capacity", "warning"));
  if (document.declaredAssetReferences.some((reference) => reference.trim().length === 0)) issues.push(issue("asset-reference", "Declared asset references must be non-empty"));
  return report(issues);
}
