import type { RenderableGuide } from "@/pipeline/render-pipeline";

const escapeHtml = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Brand constants from catalog/brand/brand-manifest.json (mvp-v1). */
const BRAND = { accent: "#e4572e", ink: "#2b2d42", paper: "#fffdf7", soft: "#f4f1e8" };

/**
 * Deterministic A4 print layout: one cover section, one section per module,
 * the composed map inline. No clocks, no randomness — same input, same HTML.
 */
export function renderGuideHtml(guide: RenderableGuide): string {
  const modules = guide.modules
    .map(
      (module) => `<section class="module"><h2>${escapeHtml(module.title)}</h2><p>${escapeHtml(module.content ?? "")}</p></section>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Trebuchet MS", "Comic Sans MS", sans-serif; color: ${BRAND.ink}; background: ${BRAND.paper}; margin: 0; }
  .cover { text-align: center; padding: 24mm 0 10mm; page-break-after: always; }
  .cover h1 { font-size: 34pt; color: ${BRAND.accent}; margin: 0 0 6mm; }
  .badge { display: inline-block; background: ${BRAND.soft}; border-radius: 12px; padding: 2mm 6mm; font-size: 11pt; }
  .map-frame { background: #ffffff; border: 3px dashed ${BRAND.accent}; border-radius: 16px; padding: 6mm; page-break-inside: avoid; }
  .map-frame svg { max-width: 100%; height: auto; }
  .module { page-break-inside: avoid; margin: 0 0 8mm; padding: 5mm; background: #ffffff; border-radius: 14px; box-shadow: 0 1px 0 ${BRAND.soft}; }
  .module h2 { font-size: 17pt; margin: 0 0 3mm; color: ${BRAND.accent}; }
  .module p { font-size: 12pt; line-height: 1.55; margin: 0; }
</style>
</head>
<body>
  <header class="cover">
    <h1>${escapeHtml(guide.title)}</h1>
    <span class="badge">Kiko Travel Books · guida 6–8 anni</span>
  </header>
  <section class="map-frame">${guide.map.svg}</section>
  ${modules}
</body>
</html>`;
}
