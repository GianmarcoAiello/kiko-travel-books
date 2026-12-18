import { describe, expect, it } from "vitest";
import type { ContentModule, GuidePlan } from "@/domain/contracts";
import type { ResearchBundle, StructuredModelRuntime } from "@/ports/providers";
import { ModelContentComposer } from "@/application/services/content-service";

const plan = { id: "plan-1", modules: [], assets: [], mapBrief: { id: "map", labels: [], markers: [], relationships: [] } } as unknown as GuidePlan;
const research: ResearchBundle = { results: [] };
const module = (id: string, content: string): ContentModule => ({ id, kind: "information", title: id, content });

function runtimeReturning(outputs: unknown[]): { runtime: StructuredModelRuntime; calls: () => number } {
  let count = 0;
  return {
    runtime: {
      generate: async <T>() => {
        const value = outputs[Math.min(count, outputs.length - 1)] as T;
        count++;
        return { value };
      },
    },
    calls: () => count,
  };
}

describe("ModelContentComposer content-safety gate", () => {
  it("retries once when composed prose trips the age-band blocklist and accepts the clean pass", async () => {
    const unsafePass = [module("m1", "Il gladiatore colpisce con la spada e molto sangue scorre all'arena.")];
    const cleanPass = [module("m1", "All'arena si svolgevano i giochi. I gladiatori erano atleti famosi!")];
    const { runtime, calls } = runtimeReturning([unsafePass, cleanPass]);
    const composed = await new ModelContentComposer(runtime).compose({ plan, research });
    expect(composed[0]?.content).toContain("atleti");
    expect(calls()).toBe(2);
  });

  it("throws invalid-output after maxAttempts when every pass is unsafe", async () => {
    const unsafePass = [module("m1", "La storia comincia di notte con un incubo terribile.")];
    const { runtime, calls } = runtimeReturning([unsafePass]);
    await expect(new ModelContentComposer(runtime, 2).compose({ plan, research })).rejects.toMatchObject({ kind: "invalid-output" });
    expect(calls()).toBe(2);
  });
});
