import type { ContentModule, GuidePlan } from "@/domain/contracts";
import { ProviderError } from "@/domain/errors";
import { contentModulesSchema } from "@/validation/guide-schemas";
import { validateContentSafety } from "@/validation/content-safety";
import type { ContentComposer, EditorialRules, ResearchBundle, StructuredModelRuntime } from "@/ports/providers";
export class ModelContentComposer implements ContentComposer {
  constructor(private readonly runtime: StructuredModelRuntime, private readonly maxAttempts = 2) {}
  async compose(input: { plan: GuidePlan; research: ResearchBundle }): Promise<ContentModule[]> {
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const result = await this.runtime.generate<ContentModule[]>({ requestId: `${input.plan.id}:content:${attempt}`, system: "Compose child-friendly Italian modules using only supplied research; return an array.", user: JSON.stringify(input), schema: contentModulesSchema });
      if (Array.isArray(result.value) && result.value.length > 0 && result.value.every((m) => m && typeof m.id === "string" && typeof m.title === "string" && typeof m.kind === "string")) {
        const safety = validateContentSafety(result.value);
        if (safety.status === "passed") return result.value;
        if (attempt === this.maxAttempts) throw new ProviderError("invalid-output", `Composed modules failed content-safety validation: ${safety.issues.map((issue) => issue.message).join("; ")}`);
        continue;
      }
      if (attempt === this.maxAttempts) throw new ProviderError("invalid-output", "Composer output failed contract validation");
    }
    throw new ProviderError("invalid-output", "Composer output failed contract validation");
  }
}
