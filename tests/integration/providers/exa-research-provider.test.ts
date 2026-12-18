import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { ExaResearchProvider } from "@/adapters/providers/exa-research-provider";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const summarizerCalls: Array<{ system: string; user: string }> = [];
const fakeSummarizer = {
  generate: async <T>(input: { system: string; user: string; schema: unknown }) => {
    summarizerCalls.push({ system: input.system, user: input.user });
    void z.object({}); // schema accepted, shape enforced by the provider below
    return { value: { summary: "Roma antica in breve.", facts: ["Il Colosseo ospitava spettacoli gladiatorî.", "La bocca della verità è una famosa maschera di marmo."], warnings: ["Alcune fonti datano il monumento in modo incerto."] } as T, providerRequestId: "sum-1" };
  },
};

const config = { apiKey: "exa-test-key", baseUrl: "https://api.exa.test" };

describe("ExaResearchProvider (mocked REST + mocked summarizer)", () => {
  it("grounds every result in at least one titled source with url and retrievedAt", async () => {
    const calls: Array<{ url: string; body: unknown; headers: Headers }> = [];
    globalThis.fetch = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init);
      calls.push({ url: new URL(request.url).pathname, body: await request.json(), headers: request.headers });
      if (new URL(request.url).pathname.endsWith("/search")) {
        return jsonResponse({ requestId: "exa-req-1", results: [
          { id: "doc-1", title: "Roma per bambini", url: "https://esempio.it/roma-bambini" },
          { id: "doc-2", title: "", url: "https://esempio.it/colosseo" },
        ] });
      }
      return jsonResponse({ results: [
        { id: "doc-1", title: "Roma per bambini", url: "https://esempio.it/roma-bambini", text: "Roma è famosa per il Colosseo e la fontana di Trevi." },
        { id: "doc-2", title: "Il Colosseo", url: "https://esempio.it/colosseo", text: "Il Colosseo è un anfiteatro romano." },
      ] });
    };
    const result = await new ExaResearchProvider(config, fakeSummarizer).resolvePlace({ name: "Roma", country: "Italia", stopId: "roma" });
    expect(result.place).toBe("Roma");
    expect(result.sources.length).toBeGreaterThanOrEqual(1);
    for (const source of result.sources) {
      expect(typeof source.title).toBe("string");
      expect(source.title.length).toBeGreaterThan(0);
      expect(source.url.startsWith("https://")).toBe(true);
      expect(Number.isNaN(Date.parse(source.retrievedAt))).toBe(false);
    }
    expect(result.facts.length).toBeGreaterThanOrEqual(1);
    expect(result.summary).toBe("Roma antica in breve.");
    expect(result.providerRequestId).toContain("exa-req-1");
    const search = calls.find((call) => call.url.endsWith("/search"));
    expect(search?.headers.get("x-api-key")).toBe("exa-test-key");
    expect(JSON.stringify(search?.body)).toContain("Roma");
    expect(summarizerCalls[0]?.user).toContain("Colosseo");
  });

  it("fails with invalid-output when search returns no sources", async () => {
    globalThis.fetch = async () => jsonResponse({ requestId: "exa-req-2", results: [] });
    await expect(new ExaResearchProvider(config, fakeSummarizer).resolvePlace({ name: "Atlantide" })).rejects.toMatchObject({ kind: "invalid-output" });
  });

  it("retries transient upstream failures before succeeding", async () => {
    let searchAttempts = 0;
    globalThis.fetch = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (new URL(new Request(input, init).url).pathname.endsWith("/search")) {
        searchAttempts++;
        if (searchAttempts < 3) return jsonResponse({ message: "slow down" }, 503);
      }
      return jsonResponse({ requestId: "r3", results: [{ id: "d", title: "T", url: "https://esempio.it/t" }] });
    };
    const provider = new ExaResearchProvider({ ...config, maxRetries: 3 }, fakeSummarizer);
    const result = await provider.resolvePlace({ name: "Pompei" });
    expect(searchAttempts).toBe(3);
    expect(result.sources.length).toBe(1);
  });

  it("maps permanent client errors to ProviderError(request)", async () => {
    globalThis.fetch = async () => jsonResponse({ message: "payment required" }, 402);
    await expect(new ExaResearchProvider(config, fakeSummarizer).resolvePlace({ name: "Roma" })).rejects.toMatchObject({ kind: "request" });
  });

  it("surfaces a 200 response with malformed JSON as invalid-output", async () => {
    globalThis.fetch = async () => new Response("<html>gateway error page</html>", { status: 200 });
    await expect(new ExaResearchProvider(config, fakeSummarizer).resolvePlace({ name: "Roma" })).rejects.toMatchObject({ code: "PROVIDER_FAILURE", kind: "invalid-output" });
  });
});
