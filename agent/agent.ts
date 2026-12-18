import { defineAgent } from "eve";
import { mockModel } from "eve/evals";

/**
 * Kiko Travel Books editorial generation agent.
 *
 * Model selection: `KIKO_MODEL_NAME` (plain "provider/model" AI Gateway id)
 * routes every turn through the real Vercel AI Gateway. When it is unset —
 * local boot proofs and smoke tests without provider credentials — the agent
 * falls back to a deterministic `mockModel` script that drives the same tools,
 * including the mandatory itinerary-confirmation pause on the built-in
 * `ask_question`, so the full turn flow is exercisable offline.
 *
 * Scripted sequence (mockModel only):
 *  1. No plan yet: emit `generate_guide_plan` with the JSON brief from the
 *     user message.
 *  2. Plan present, no answer yet: emit `ask_question` to confirm the
 *     itinerary (durably parks the turn until inputResponses arrive).
 *  3. Approved and no map yet: emit `compose_map`.
 *  4. Everything settled: final Italian progress summary.
 */

const PLAN_TOOL = "generate_guide_plan";
const ASK_TOOL = "ask_question";
const MAP_TOOL = "compose_map";

interface PlanToolOutput {
  jobId?: string;
  planId?: string;
  destinationLabel?: string;
  mapType?: string;
  moduleCount?: number;
}

interface AskToolOutput {
  optionId?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const guideModelScript = mockModel(({ lastUserMessage, toolResults }) => {
  const planned = toolResults.find((result) => result.name === PLAN_TOOL);
  const answer = toolResults.find((result) => result.name === ASK_TOOL);

  if (!planned) {
    let request: unknown;
    try {
      request = JSON.parse(lastUserMessage ?? "");
    } catch {
      request = undefined;
    }
    if (!isRecord(request)) {
      return "Per generare una guida mi serve il brief come oggetto JSON GuideRequest valido. Riprova incollando il brief completo.";
    }
    return { toolCalls: [{ name: PLAN_TOOL, input: { request } }] };
  }

  const plan = (isRecord(planned.output) ? planned.output : {}) as PlanToolOutput;
  if (!answer) {
    return {
      toolCalls: [
        {
          name: ASK_TOOL,
          input: {
            prompt:
              `Ho normalizzato il brief e preparato il piano della guida` +
              `${typeof plan.moduleCount === "number" ? ` (${plan.moduleCount} moduli)` : ""}. ` +
              `Approvi l'itinerario prima che generi contenuti, illustrazioni e PDF?`,
            options: [
              { id: "approve", label: "Approva l'itinerario" },
              { id: "revise", label: "Chiedi modifiche" },
            ],
            allowFreeform: false,
          },
        },
      ],
    };
  }

  const optionId = (isRecord(answer.output) ? answer.output : {}) as AskToolOutput;
  if (optionId.optionId === "revise" || !plan.jobId) {
    return "Nessun problema: dimmi cosa cambiare nel brief e rigenero il piano con generate_guide_plan.";
  }

  const mapped = toolResults.find((result) => result.name === MAP_TOOL);
  if (!mapped) {
    return { toolCalls: [{ name: MAP_TOOL, input: { jobId: plan.jobId } }] };
  }
  const map = mapped.output as { artifactId?: string } | undefined;

  return (
    `Itinerario approvato. Piano salvato (${plan.planId ?? "sconosciuto"}), mappa pronta ` +
    `(${map?.artifactId ?? "sconosciuta"}). Prossimi passi: research_place per ogni tappa, ` +
    `compose_content, resolve_assets, render_and_validate e publish_guide.`
  );
});

const modelId = process.env.KIKO_MODEL_NAME || undefined;

export default defineAgent({
  model: modelId ? modelId : guideModelScript,
  ...(modelId ? {} : { modelContextWindowTokens: 128_000 }),
  // playwright (pulled in by render_and_validate via ChromiumGuideRenderer)
  // ships a native fsevents binary the eve bundler cannot inline; keep it at
  // plain Node.js resolution instead (see node_modules/eve/docs/agent-config.md).
  build: { externalDependencies: ["playwright"] },
});
