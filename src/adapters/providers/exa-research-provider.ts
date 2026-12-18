import { z } from "zod";
import { ProviderError } from "@/domain/errors";
import type { PlaceInput, ResearchProvider, ResearchResult, SourceReference } from "@/ports/providers";

export type ExaResearchProviderConfig = {
  apiKey: string;
  baseUrl?: string;
  numResults?: number;
  maxContentCharacters?: number;
  timeoutMs?: number;
  maxRetries?: number;
};

export function exaResearchProviderConfig(env: NodeJS.ProcessEnv = process.env): ExaResearchProviderConfig {
  const apiKey = env.EXA_API_KEY;
  if (!apiKey) throw new ProviderError("configuration", "EXA_API_KEY is required for the Exa research provider");
  return { apiKey, ...(env.EXA_BASE_URL ? { baseUrl: env.EXA_BASE_URL } : {}) };
}

const DEFAULTS = { baseUrl: "https://api.exa.ai", numResults: 4, maxContentCharacters: 4000, timeoutMs: 30_000, maxRetries: 2 } as const;

const exaPageShape = z.object({ id: z.string().optional(), title: z.string().optional(), url: z.string(), text: z.string().optional() });
type ExaPage = z.infer<typeof exaPageShape>;

/** Summarization contract for the gateway model over retrieved page text. */
const researchSummarySchema = z.object({
  summary: z.string().min(1),
  facts: z.array(z.string().min(1)).min(1),
  warnings: z.array(z.string()),
});

type SummarizerRuntime = { generate<T>(input: { system: string; user: string; schema: unknown; requestId: string }): Promise<{ value: T; providerRequestId?: string }> };

/**
 * ResearchProvider backed by Exa REST (POST /search + POST /contents, x-api-key
 * auth) followed by a gateway-model summarization pass that turns retrieved
 * page text into an Italian summary plus facts/warnings. Sources always carry
 * title+url+retrievedAt, so every result stays grounded in real web pages.
 */
export class ExaResearchProvider implements ResearchProvider {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly config: ExaResearchProviderConfig, private readonly summarizer: SummarizerRuntime, fetchImpl: typeof fetch = fetch) {
    this.fetchFn = (...args) => fetchImpl(...args);
  }

  async resolvePlace(input: PlaceInput): Promise<ResearchResult> {
    const place = input.name.trim();
    if (!place) throw new ProviderError("request", "Research requires a non-empty place name");
    const query = [place, input.country?.trim()].filter(Boolean).join(", ");
    const requestIdBase = `${input.stopId ?? "place"}:${place.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const settings: Required<Pick<ExaResearchProviderConfig, "baseUrl" | "numResults" | "maxContentCharacters" | "timeoutMs" | "maxRetries">> & { apiKey: string } = {
      apiKey: this.config.apiKey,
      baseUrl: this.config.baseUrl ?? DEFAULTS.baseUrl,
      numResults: this.config.numResults ?? DEFAULTS.numResults,
      maxContentCharacters: this.config.maxContentCharacters ?? DEFAULTS.maxContentCharacters,
      timeoutMs: this.config.timeoutMs ?? DEFAULTS.timeoutMs,
      maxRetries: this.config.maxRetries ?? DEFAULTS.maxRetries,
    };

    const search = await this.postJson(`${settings.baseUrl}/search`, { query, numResults: settings.numResults, type: "auto", moderation: true }, settings, `${requestIdBase}:search`);
    const hits = toPages(search.body).filter((page) => URL.canParse(page.url));
    if (hits.length === 0) throw new ProviderError("invalid-output", `Exa returned no usable sources for ${place}`);

    // Page text enriches the summarization context; a contents failure only degrades quality.
    const contents = await this.postJson(`${settings.baseUrl}/contents`, { ids: hits.slice(0, settings.numResults).map((page) => page.id ?? page.url), text: { maxCharacters: settings.maxContentCharacters } }, settings, `${requestIdBase}:contents`).catch(() => ({ body: {} as unknown }));
    const pages = mergePageTexts(hits, toPages(contents.body));

    const context = pages.map((page, index) => `[${index + 1}] ${page.title && page.title.length > 0 ? page.title : page.url}\n${(page.text ?? "").trim()}`).join("\n\n");
    let summarized: z.infer<typeof researchSummarySchema>;
    try {
      const result = await this.summarizer.generate<z.infer<typeof researchSummarySchema>>({
        system: "Riassumi i contenuti web per una guida di viaggio per bambini di 6-8 anni, in italiano semplice. Estrai fatti verificati dalle pagine fornite e segnala nelle warnings le informazioni incerte o inadatte ai bambini. Usa solo le informazioni presenti nelle pagine.",
        user: `Luogo: ${query}\n\nPagine recuperate:\n${context}`,
        schema: researchSummarySchema,
        requestId: `${requestIdBase}:summarize`,
      });
      summarized = result.value;
    } catch (error) {
      throw error instanceof ProviderError ? error : new ProviderError("invalid-output", "Research summarization failed");
    }

    const retrievedAt = new Date().toISOString();
    const sources: SourceReference[] = hits.slice(0, settings.numResults).map((page) => ({
      title: page.title && page.title.length > 0 ? page.title : page.url,
      url: page.url,
      retrievedAt,
    }));
    return { place, summary: summarized.summary, facts: summarized.facts, sources, warnings: summarized.warnings, ...(search.requestId ? { providerRequestId: `exa:${search.requestId}` } : {}) };
  }

  private async postJson(url: string, body: unknown, settings: { apiKey: string; timeoutMs: number; maxRetries: number }, requestId: string): Promise<{ body: unknown; requestId?: string }> {
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), settings.timeoutMs);
      try {
        const response = await this.fetchFn(url, {
          method: "POST",
          signal: controller.signal,
          headers: { "content-type": "application/json", "x-api-key": settings.apiKey, "x-request-id": requestId },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          if ((response.status === 408 || response.status === 429 || response.status >= 500) && attempt < settings.maxRetries) continue;
          throw new ProviderError(response.status >= 500 ? "transient" : "request", `Exa request failed (${response.status})`);
        }
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          // HTTP 200 with an unparseable body is malformed upstream output, not a transient fault.
          throw new ProviderError("invalid-output", "Exa returned a response whose body is not valid JSON");
        }
        const headerRequestId = response.headers.get("x-exa-request-id");
        const requestIdFromHeader = headerRequestId !== null && headerRequestId.length > 0 ? headerRequestId : payload instanceof Object && "requestId" in payload && typeof (payload as { requestId: unknown }).requestId === "string" ? (payload as { requestId: string }).requestId : undefined;
        return { body: payload, ...(requestIdFromHeader ? { requestId: requestIdFromHeader } : {}) };
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        if (attempt < settings.maxRetries) continue;
        if (error instanceof DOMException && error.name === "AbortError") throw new ProviderError("timeout", "Exa request timed out");
        throw new ProviderError("transient", "Exa request could not be completed");
      } finally {
        clearTimeout(timer);
      }
    }
  }
}

function toPages(body: unknown): ExaPage[] {
  const results = body instanceof Object && "results" in body ? (body as { results: unknown }).results : null;
  if (!Array.isArray(results)) return [];
  return results.flatMap((raw) => {
    const parsed = exaPageShape.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
}

function mergePageTexts(hits: ExaPage[], fetched: ExaPage[]): ExaPage[] {
  const textById = new Map(fetched.filter((page) => page.text !== undefined).map((page) => [page.id ?? page.url, page.text] as const));
  return hits.map((hit) => {
    const text = textById.get(hit.id ?? hit.url);
    return text ? { ...hit, text } : hit;
  });
}
