import type { ContentModule, ValidationIssue, ValidationReport } from "@/domain/contracts";

/**
 * Deterministic age-band (6-8) content safety for Italian guide prose.
 *
 * Three checks, all local and reproducible:
 *  1. Lexicon blocklist — whole-word matching on diacritics-folded tokens so
 *     legit words are never tripped by substrings ("armadio" is not "arma").
 *  2. Sentence length cap — any sentence above `maxSentenceWords` words fails.
 *  3. Readability heuristic — average sentence length above
 *     `maxAverageWordsPerSentence` across a module fails.
 *
 * The composer path calls this over composed ContentModule[] text; workflow
 * integration happens in a later task.
 */
export type ContentSafetyRules = { maxSentenceWords?: number; maxAverageWordsPerSentence?: number };
export const DEFAULT_CONTENT_SAFETY_RULES = { maxSentenceWords: 18, maxAverageWordsPerSentence: 13 } as const;

/** Italian terms unsuitable for a 6-8 audience: violence, fear, adult content. Extend deliberately. */
const BLOCKLIST = new Set([
  // violenza
  "ammazzare", "ammazza", "ammazzato", "uccidere", "uccide", "ucciso", "uccisa", "uccisione",
  "assassino", "assassinio", "sangue", "sanguinario", "coltello", "pistola", "fucile", "bomba", "bombe",
  "esplosione", "guerra", "guerre", "terrorista", "terrorismo", "tortura", "torture",
  // paura / horror
  "incubo", "incubi", "terrore", "terrificante", "orrore", "orrori", "demone", "demoni", "macabro",
  // contenuti per adulti
  "sesso", "porno", "pornografia", "pornografico", "droga", "droghe", "nudo", "nuda", "alcol",
]);

/** Folds accents and lowercases so "Incubo" and "pericolo`" style variants match the lexicon. */
export function foldItalianToken(token: string): string {
  return token.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const tokenize = (text: string): string[] =>
  foldItalianToken(text).split(/[^a-z]+/).filter((token) => token.length > 0);

const splitSentences = (text: string): string[] =>
  text.split(/(?:[.!?…]+|\n+)\s*/).map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 0);

const unsafeIssue = (path: string, message: string): ValidationIssue => ({ code: "unsafe-content", path, message, severity: "error" });
const report = (issues: ValidationIssue[]): ValidationReport => ({ status: issues.length > 0 ? "failed" : "passed", issues });

export function validateContentSafety(modules: readonly ContentModule[], rules: ContentSafetyRules = {}): ValidationReport {
  if (!Array.isArray(modules)) return report([unsafeIssue("$", "Content modules must be an array for safety validation")]);
  const limits = { ...DEFAULT_CONTENT_SAFETY_RULES, ...rules };
  const issues: ValidationIssue[] = [];
  modules.forEach((module, index) => {
    if (!module || typeof module !== "object") return;
    const path = `modules[${index}]`;
    const label = typeof module.id === "string" && module.id.length > 0 ? module.id : path;
    const prose = typeof module.content === "string" ? module.content : "";
    if (prose.trim().length === 0) return;

    const offending = new Set<string>(tokenize(prose).filter((token) => BLOCKLIST.has(token)));
    if (offending.size > 0) issues.push(unsafeIssue(`${path}.content`, `Il modulo "${label}" contiene termini non adatti alla fascia 6-8: ${[...offending].sort().join(", ")}`));

    const sentences = splitSentences(prose);
    const wordCounts = sentences.map((sentence) => tokenize(sentence).length).filter((count) => count > 0);
    const tooLong = wordCounts.filter((count) => count > limits.maxSentenceWords);
    if (tooLong.length > 0) issues.push(unsafeIssue(`${path}.content`, `Il modulo "${label}" ha ${tooLong.length} frase/i più lunga/e di ${limits.maxSentenceWords} parole: troppo complessa per i lettori 6-8`));

    if (wordCounts.length >= 2) {
      const average = wordCounts.reduce((sum, count) => sum + count, 0) / wordCounts.length;
      if (average > limits.maxAverageWordsPerSentence) {
        issues.push(unsafeIssue(`${path}.content`, `Il modulo "${label}" ha una complessità media di ${average.toFixed(1)} parole per frase (limite ${limits.maxAverageWordsPerSentence})`));
      }
    }
  });
  return report(issues);
}
