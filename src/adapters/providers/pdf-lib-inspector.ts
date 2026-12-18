import { PDFDocument } from "pdf-lib";
import type { ValidationIssue, ValidationReport } from "@/domain/contracts";
import type { DocumentInspector, RenderedDocument } from "@/pipeline/render-pipeline";

const report = (issues: ValidationIssue[]): ValidationReport => ({
  status: issues.some((i) => i.severity === "error") ? "failed" : issues.length ? "needs-revision" : "passed",
  issues,
});
const issue = (code: string, message: string, severity: ValidationIssue["severity"] = "error"): ValidationIssue => ({ code, path: "document", message, severity });

const PT_TO_MM = 25.4 / 72;

/** Real PDF inspection via pdf-lib: parseability, page count, physical A4 size. */
export class PdfLibDocumentInspector implements DocumentInspector {
  async inspect(document: RenderedDocument): Promise<ValidationReport> {
    const issues: ValidationIssue[] = [];
    let pageCount = 0;
    let widthMm = 0;
    let heightMm = 0;
    try {
      // Encrypted documents are rejected by load() here rather than silently accepted.
      const pdf = await PDFDocument.load(document.pdfArtifact.bytes);
      pageCount = pdf.getPageCount();
      const first = pdf.getPage(0);
      const { width, height } = first.getSize();
      widthMm = Math.round(width * PT_TO_MM);
      heightMm = Math.round(height * PT_TO_MM);
    } catch {
      issues.push(issue("pdf-integrity", "PDF bytes could not be parsed as a document"));
    }
    if (pageCount === 0) issues.push(issue("page-count", "PDF has no pages"));
    if (pageCount >= 1 && pageCount !== document.pageCount) issues.push(issue("page-count", "Declared page count does not match the document"));
    if (pageCount >= 1 && (Math.abs(widthMm - 210) > 2 || Math.abs(heightMm - 297) > 2)) {
      issues.push(issue("print-dimensions", `PDF pages must be A4 (210x297mm ±2), found ${widthMm}x${heightMm}mm`));
    }
    if (document.overflow) issues.push(issue("page-overflow", "Rendered content exceeds the configured page capacity", "warning"));
    return report(issues);
  }
}
