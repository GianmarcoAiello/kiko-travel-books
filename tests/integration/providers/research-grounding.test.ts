import { describe, expect, it } from "vitest";
import { HttpResearchProvider } from "@/adapters/providers/research-provider";
describe("research grounding", () => { it("requires source references", async () => { const old = globalThis.fetch; globalThis.fetch = async () => new Response(JSON.stringify({ place: "Kyoto", summary: "A city", sources: [] }), { status: 200 }); await expect(new HttpResearchProvider({ endpoint: "https://research.test", apiKey: "test" }).resolvePlace({ name: "Kyoto" })).rejects.toMatchObject({ kind: "invalid-output" }); globalThis.fetch = old; }); });
