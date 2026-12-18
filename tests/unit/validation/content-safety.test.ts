import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT_SAFETY_RULES, validateContentSafety } from "@/validation/content-safety";
import type { ContentModule } from "@/domain/contracts";

const module = (id: string, content: string): ContentModule => ({ id, kind: "information", title: `Titolo ${id}`, content });

describe("content safety validator", () => {
  it("passes clean child-friendly italian modules", () => {
    const clean = [
      module("intro-roma", "Roma è una città piena di sorprese! Il Colosseo è un anfiteatro antico. I gladiatori combattevano qui duemila anni fa."),
      module("gioco-piazza", "In piazza Navona puoi giocare a indovinare le fontane. Quanti delfini vedi? Contali con i tuoi amici."),
    ];
    expect(validateContentSafety(clean)).toMatchObject({ status: "passed", issues: [] });
  });

  it("flags violence lexicon terms with unsafe-content errors", () => {
    const report = validateContentSafety([module("drago", "Il cavaliere affronta il drago e lo uccide con la spada. Molto sangue scorre nel bosco.")]);
    expect(report.status).toBe("failed");
    const codes = new Set(report.issues.map((issue) => issue.code));
    expect(codes.has("unsafe-content")).toBe(true);
    expect(report.issues.every((issue) => issue.severity === "error")).toBe(true);
    expect(report.issues.some((issue) => issue.message.includes("drago"))).toBe(true);
  });

  it("flags scary terms regardless of accents and capitalisation", () => {
    const report = validateContentSafety([module("notte", "Quella notte il bambino fece un Incubo terribile: un ORRORE senza fine.")]);
    expect(report.status).toBe("failed");
    expect(report.issues.filter((issue) => issue.code === "unsafe-content").length).toBeGreaterThanOrEqual(1);
  });

  it("flags adult-content terms", () => {
    const report = validateContentSafety([module("citta-adulta", "Nel quartiere si vedono insegne di locali per adulti e si parla di droga.")]);
    expect(report.status).toBe("failed");
    expect(report.issues.some((issue) => issue.code === "unsafe-content" && issue.message.includes("citta-adulta"))).toBe(true);
  });

  it("flags sentences longer than the age-band limit", () => {
    const longSentence = "Il treno parte dalla stazione e attraversa campi infiniti mentre i passeggeri guardano dal finestrino i villaggi che scorrono lontano verso colline sempre più blu.";
    expect(longSentence.split(/\s+/).length).toBeGreaterThan(DEFAULT_CONTENT_SAFETY_RULES.maxSentenceWords);
    const report = validateContentSafety([module("treno", longSentence)]);
    expect(report.status).toBe("failed");
    expect(report.issues.some((issue) => issue.code === "unsafe-content" && issue.message.includes("lunga"))).toBe(true);
  });

  it("flags modules whose average sentence length exceeds the readability cap", () => {
    const borderline = "Il museo espone reperti archeologici straordinari provenienti da scienze antiche recentissime";
    const report = validateContentSafety([module("museo", `${borderline}. ${borderline}. ${borderline}.`)], { maxSentenceWords: 12, maxAverageWordsPerSentence: 9 });
    expect(report.status).toBe("failed");
    expect(report.issues.some((issue) => issue.message.includes("complessità"))).toBe(true);
  });

  it("only reports offending modules and keeps clean ones untouched", () => {
    const report = validateContentSafety([
      module("buono", "Oggi visitiamo la torre. Saliamo insieme! Quanta scala fa?"),
      module("cattivo", "La storia parla di una battaglia con pistola e fucile."),
    ]);
    expect(report.status).toBe("failed");
    expect(report.issues.every((issue) => issue.message.includes("cattivo"))).toBe(true);
  });

  it("ignores modules without prose content", () => {
    const empty: ContentModule = { id: "vuoto", kind: "activity", title: "Attività" };
    expect(validateContentSafety([empty])).toMatchObject({ status: "passed", issues: [] });
  });

  it("fails structurally invalid input instead of passing silently", () => {
    const report = validateContentSafety(undefined as unknown as ContentModule[]);
    expect(report.status).toBe("failed");
    expect(report.issues.length).toBeGreaterThan(0);
  });
});
