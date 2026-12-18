import { PDFDocument } from "pdf-lib";
import type { RenderableGuide, RenderedDocument, GuideRenderer } from "@/pipeline/render-pipeline";
import { renderGuideHtml } from "./html-guide-template";

export type ChromiumRendererOptions = {
  /** Absolute path to a Chrome/Chromium binary; overrides channel detection. */
  executablePath?: string;
  /** Playwright browser channel (e.g. "chrome" for system Chrome). */
  channel?: string;
  /** Page capacity for the guide format; exceeding it flags overflow. */
  maxPages?: number;
};

const MM_PER_INCH = 25.4;
/** A4 content width in CSS px at 96dpi minus the 14mm side margins. */
const A4_CONTENT_WIDTH_PX = Math.floor(((210 - 28) / MM_PER_INCH) * 96);
/** A4 content height in CSS px at 96dpi minus the 14mm top+bottom margins. */
const A4_CONTENT_HEIGHT_PX = Math.floor(((297 - 28) / MM_PER_INCH) * 96);

/**
 * Production renderer: HTML template → headless Chromium print → PDF.
 * On Vercel Functions swap in @sparticuz/chromium via `executablePath`
 * (packaging handled by the deployment task); locally the system Chrome
 * channel avoids shipping a browser build per platform.
 */
export class ChromiumGuideRenderer implements GuideRenderer {
  constructor(private readonly options: ChromiumRendererOptions = {}) {}

  async render(input: RenderableGuide): Promise<RenderedDocument> {
    const maxPages = this.options.maxPages ?? 16;
    const { chromium } = await import("playwright");
    const launchOptions = this.options.executablePath
      ? { executablePath: this.options.executablePath }
      : this.options.channel
        ? { channel: this.options.channel }
        : {};
    const browser = await chromium.launch({ ...launchOptions, args: ["--no-sandbox"] });
    try {
      // Measure at true print width so line wrapping matches pagination.
      const page = await browser.newPage({ viewport: { width: A4_CONTENT_WIDTH_PX, height: A4_CONTENT_HEIGHT_PX } });
      await page.emulateMedia({ media: "print" });
      await page.setContent(renderGuideHtml(input), { waitUntil: "load" });
      const pdfBytes = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
      const pdf = await PDFDocument.load(pdfBytes);
      return {
        pdfArtifact: { kind: "pdf", artifactId: `pdf-${input.id}`, bytes: new Uint8Array(pdfBytes) },
        pageCount: pdf.getPageCount(),
        widthMm: 210,
        heightMm: 297,
        mediaType: "application/pdf",
        declaredAssetReferences: [...input.assetReferences],
        overflow: pdf.getPageCount() > maxPages,
      };
    } finally {
      await browser.close();
    }
  }
}
