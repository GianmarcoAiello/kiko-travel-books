import type { ApprovedItinerary, GuidePlan } from "@/domain/contracts";
import { ProviderError } from "@/domain/errors";
import { validateGuidePlan } from "@/validation/contract-validators";
import { guidePlanSchema } from "@/validation/guide-schemas";
import type { EditorialRules, GuidePlanner, StructuredModelRuntime } from "@/ports/providers";
export class ModelGuidePlanner implements GuidePlanner {
  constructor(private readonly runtime: StructuredModelRuntime, private readonly maxAttempts = 2) {}
  async createPlan(input: { itinerary: ApprovedItinerary; rules: EditorialRules }): Promise<GuidePlan> {
    let last: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try { const result = await this.runtime.generate<GuidePlan>({ requestId: `${input.itinerary.id}:plan:${attempt}`, system: "Create only a structured Kiko GuidePlan. Follow the supplied editorial rules.", user: JSON.stringify(input), schema: guidePlanSchema }); const report = validateGuidePlan(result.value); if (report.status === "passed") return result.value; throw new ProviderError("invalid-output", "Planner output failed contract validation"); } catch (error) { last = error; if (!(error instanceof ProviderError) || error.kind !== "invalid-output" || attempt === this.maxAttempts) throw error; }
    }
    throw last;
  }
}
