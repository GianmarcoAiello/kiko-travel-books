import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test, vi } from "vitest";

// The smoke suite drives the offline mockModel script: blank the credential
// env vars before agent modules are imported so a local `.env.local` with real
// credentials cannot flip the tool runtime onto durable adapters (the smoke
// suite verifies offline tool logic; adapters have their own suites).
vi.hoisted(() => {
  process.env.KIKO_MODEL_NAME = "";
  process.env.DATABASE_URL = "";
  process.env.BLOB_READ_WRITE_TOKEN = "";
});
import smokeAgent from "../../agent/agent";
import reportProgressTool from "../../agent/tools/report_progress";
import generateGuidePlanTool from "../../agent/tools/generate_guide_plan";
import researchPlaceTool from "../../agent/tools/research_place";
import composeMapTool from "../../agent/tools/compose_map";
import publishGuideTool from "../../agent/tools/publish_guide";
import { artifactService, getGenerationSession, rememberManifest } from "../../agent/lib/generation-runtime";
import type { GenerationSession } from "../../agent/lib/generation-runtime";
import type { ToolContext } from "eve/tools";
import japanAJson from "@/../fixtures/japan/japan-a-first-explorer.v1.json";
import type { GuideRequest, ValidationReport } from "@/domain/contracts";
const japanA = japanAJson as GuideRequest;

/**
 * Eve-runtime smoke checks (Tasks 1 and 6).
 *
 * Scope and an explicit limitation: every published `eve` version, including
 * the installed 0.42.0, declares `"engines": {"node": ">=24"}` and enforces it
 * at runtime — `eve/bin/eve.js`'s `assertSupportedNodeVersion()` runs
 * unconditionally before any CLI subcommand (`init`, `dev`, `start`, `build`,
 * `eval`). These suites therefore verify, without the CLI:
 *
 *   1. The installed package still matches the documented version/engine
 *      contract recorded in docs/superpowers/notes/eve-runtime-verification.md.
 *   2. Authored tools are real, typecheck-valid `defineTool`s whose `execute`
 *      drives the real application layer (workflow steps, artifact store) and
 *      is idempotent on repeat calls — a tool's `execute` is a plain function
 *      and needs no running eve harness.
 *   3. `agent/agent.ts` is a real, typecheck-valid `defineAgent` whose model is
 *      the deterministic `mockModel` script (from `eve/evals`) used whenever
 *      KIKO_MODEL_NAME is unset. Its returned object exposes the AI SDK
 *      `doGenerate` surface eve's runtime calls, so driving `doGenerate`
 *      step-by-step with the tool-result history eve would have accumulated
 *      exercises the scripted HITL flow: generate_guide_plan → ask_question
 *      (the built-in pause tool) → compose_map → final summary. What this does
 *      NOT prove here is eve's own server parking the turn at `session.waiting`
 *      and resuming it; that HTTP-level proof runs against a live
 *      `next dev` + eve dev server under Node 24 and is recorded in
 *      docs/superpowers/notes/eve-runtime-verification.md.
 */

interface MinimalLanguageModelContentPart {
  readonly type: string;
  readonly text?: string;
  readonly toolName?: string;
  readonly input?: string;
  readonly toolCallId?: string;
}

interface MinimalLanguageModelGenerateResult {
  readonly content: readonly MinimalLanguageModelContentPart[];
  readonly finishReason: { readonly unified: string };
}

interface MinimalLanguageModelToolResultPart {
  readonly type: "tool-result";
  readonly toolCallId: string;
  readonly toolName: string;
  readonly output: { readonly type: "json"; readonly value: unknown };
}

/** The shape `agent/tools/report_progress.ts` resolves to per its `outputSchema`. */
interface ReportProgressOutput {
  readonly step: string;
  readonly status: "ok" | "warning";
  readonly note?: string;
  readonly recordedAt: string;
}

interface MinimalLanguageModelMessage {
  readonly role: "user" | "tool";
  readonly content: readonly (
    | { readonly type: "text"; readonly text: string }
    | MinimalLanguageModelToolResultPart
  )[];
}

/** Structural subset of the AI SDK v3 provider surface `mockModel` implements. */
interface MinimalLanguageModel {
  doGenerate(options: {
    prompt: readonly MinimalLanguageModelMessage[];
  }): Promise<MinimalLanguageModelGenerateResult>;
}

function userTurn(text: string): MinimalLanguageModelMessage {
  return { role: "user", content: [{ type: "text", text }] };
}

function toolResultTurn(toolName: string, output: unknown): MinimalLanguageModelMessage {
  return {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: `call-${toolName}`,
        toolName,
        output: { type: "json", value: output },
      },
    ],
  };
}

function findToolCall(result: MinimalLanguageModelGenerateResult, toolName: string) {
  return result.content.find((part) => part.type === "tool-call" && part.toolName === toolName);
}

function findText(result: MinimalLanguageModelGenerateResult): string | undefined {
  return result.content.find((part) => part.type === "text")?.text;
}

/**
 * `defineTool`'s general `execute` signature may be sync, async, or an async
 * generator (see node_modules/eve/docs/tools/overview.mdx), so its inferred
 * return type is that union. Every tool here resolves a single object, so the
 * tests narrow through this helper instead of fighting the general inference.
 */
interface PlanToolOutput {
  readonly jobId: string;
  readonly ownerId: string;
  readonly itineraryArtifactId: string;
  readonly itineraryReused: boolean;
  readonly planArtifactId: string;
  readonly planId: string;
  readonly mapType: string;
  readonly moduleCount: number;
  readonly assetCount: number;
}
interface MapToolOutput {
  readonly jobId: string;
  readonly artifactId: string;
  readonly reused: boolean;
  readonly width: number;
  readonly height: number;
  readonly markerCount: number;
  readonly relationshipCount: number;
}
type ToolExecuteResult<T> = T | AsyncIterable<T>;

async function resolveOutput<T>(pending: ToolExecuteResult<T> | Promise<ToolExecuteResult<T>>): Promise<T> {
  const settled = await pending;
  if (typeof (settled as AsyncIterable<unknown>)[Symbol.asyncIterator] === "function") {
    throw new Error("tool unexpectedly returned an async-generator output");
  }
  return settled as T;
}

const noCtx = {} as unknown as ToolContext;

const encoder = new TextEncoder();

/**
 * Persists the pdf + validation-report pair exactly the way render_and_validate
 * would, so the publish gate can be exercised without a Chromium binary. The
 * forged idempotency keys mirror the tool's own step keying on purpose.
 */
async function forgeRenderOutputs(session: GenerationSession, report: ValidationReport): Promise<void> {
  const pdf = await artifactService.writeArtifact(
    {
      ownerId: session.job.ownerId,
      jobId: session.job.id,
      kind: "pdf",
      idempotencyKey: `${session.job.id}:render:v0:a0`,
      contentType: "application/pdf",
      dependencyIds: [],
      stepKey: "render",
    },
    encoder.encode("%PDF-1.4 forged-for-publish-gate-test"),
  );
  rememberManifest(session, pdf);
  const validation = await artifactService.writeArtifact(
    {
      ownerId: session.job.ownerId,
      jobId: session.job.id,
      kind: "validation-report",
      idempotencyKey: `${session.job.id}:validate:v0:a0`,
      contentType: "application/json",
      dependencyIds: [pdf.id],
      stepKey: "validate",
    },
    encoder.encode(JSON.stringify(report)),
  );
  rememberManifest(session, validation);
}

describe("eve runtime skeleton (Task 1 smoke check)", () => {
  test("installed eve package matches the documented version + Node engine contract", () => {
    const pkgPath = fileURLToPath(new URL("../../node_modules/eve/package.json", import.meta.url));
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      version: string;
      engines?: { node?: string };
    };

    expect(pkg.version).toBe("0.42.0");
    expect(pkg.engines?.node).toBe(">=24");
  });

  test("report_progress tool executes the one typed step with an application-neutral shape", async () => {
    expect(reportProgressTool.description).toBeTruthy();

    // This tool's execute() ignores ctx entirely, so an empty stub is
    // sufficient here; a real eve session supplies the full ToolContext.
    const result = (await reportProgressTool.execute(
      { step: "verify-eve-runtime", status: "ok" },
      noCtx,
    )) as ReportProgressOutput;

    expect(result).toMatchObject({ step: "verify-eve-runtime", status: "ok" });
    expect(typeof result.recordedAt).toBe("string");
    expect(Number.isNaN(Date.parse(result.recordedAt))).toBe(false);

    // Application-neutral: no travel-domain vocabulary leaks into the tool's output.
    const serialized = JSON.stringify(result).toLowerCase();
    for (const domainTerm of ["trip", "itinerary", "guide", "destination"]) {
      expect(serialized).not.toContain(domainTerm);
    }
  });
});

describe("kiko generation agent (Task 6)", () => {
  test("editorial skill exists as a packaged SKILL.md with a routing description", () => {
    const skillPath = fileURLToPath(
      new URL("../../agent/skills/editorial-age-6-8/SKILL.md", import.meta.url),
    );
    const skill = readFileSync(skillPath, "utf8");
    expect(skill).toMatch(/^---\n/);
    expect(skill).toContain("description:");
    expect(skill.toLowerCase()).toContain("6-8");
  });

  test("generate_guide_plan normalizes and plans through the real workflow steps, idempotently", async () => {
    expect(generateGuidePlanTool.description).toBeTruthy();

    const first = await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute({ request: japanA }, noCtx));
    expect(first.jobId).toBe(japanA.id);
    expect(first.itineraryReused).toBe(false);
    expect(first.moduleCount).toBe(japanA.trip.stops.length * 2);
    expect(first.assetCount).toBe(japanA.trip.stops.length);

    const second = await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute({ request: japanA }, noCtx));
    expect(second.itineraryReused).toBe(true);
    expect(second.planArtifactId).toBe(first.planArtifactId);
    expect(second.mapType).toBe(first.mapType);
  });

  test("research_place surfaces a clean configuration error when EXA_API_KEY is absent", async () => {
    // Ensure the job session exists so the failure comes from provider config,
    // not from a missing prerequisite.
    await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute({ request: japanA }, noCtx));

    const previous = process.env.EXA_API_KEY;
    delete process.env.EXA_API_KEY;
    try {
      await expect(
        researchPlaceTool.execute({ jobId: japanA.id, name: "Tokyo", stopId: "tokyo" }, noCtx),
      ).rejects.toThrow(/EXA_API_KEY/);
    } finally {
      if (previous !== undefined) process.env.EXA_API_KEY = previous;
    }
  });

  test("compose_map composes the SVG map artifact for a planned job", async () => {
    const result = await resolveOutput<MapToolOutput>(composeMapTool.execute({ jobId: japanA.id }, noCtx));
    expect(result.reused).toBe(false);
    expect(result.width).toBeGreaterThan(0);
    expect(result.markerCount).toBe(japanA.trip.stops.length);
    expect(result.relationshipCount).toBe(japanA.trip.relationships.length);
  });

  test("publish_guide refuses to publish without a validation report or with a non-passed one", async () => {
    await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute({ request: japanA }, noCtx));
    const session = getGenerationSession(japanA.id);

    // No render outputs at all: the missing-report error fires first.
    await expect(publishGuideTool.execute({ jobId: japanA.id }, noCtx)).rejects.toThrow(/render_and_validate/);

    // A needs-revision report is NOT publishable, even though a pdf exists.
    await forgeRenderOutputs(session, {
      status: "needs-revision",
      issues: [{ code: "page-overflow", path: "document", message: "overflow warning", severity: "warning" }],
    });
    await expect(publishGuideTool.execute({ jobId: japanA.id }, noCtx)).rejects.toThrow(/cannot be published[\s\S]*needs-revision/);
  });

  test("publish_guide publishes only after validation passed and is idempotent", async () => {
    const passedRequest: GuideRequest = { ...japanA, id: "japan-a-publish-passed" };
    await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute({ request: passedRequest }, noCtx));
    await forgeRenderOutputs(getGenerationSession(passedRequest.id), { status: "passed", issues: [] });

    const published = await resolveOutput<{
      jobId: string;
      publishedArtifactId: string;
      reused: boolean;
      status: "available";
    }>(publishGuideTool.execute({ jobId: passedRequest.id }, noCtx));
    expect(published.status).toBe("available");
    expect(published.jobId).toBe(passedRequest.id);
    expect(published.reused).toBe(false);

    const again = await resolveOutput<{ reused: boolean }>(publishGuideTool.execute({ jobId: passedRequest.id }, noCtx));
    expect(again.reused).toBe(true);
  });

  test("scripted HITL turn: plan -> ask_question pause -> resume approval -> map -> summary", async () => {
    // The agent must be the offline mockModel script whenever KIKO_MODEL_NAME is unset.
    expect(process.env.KIKO_MODEL_NAME || undefined).toBeUndefined();
    expect(smokeAgent.model).toBeTruthy();
    // mockModel() never calls a real provider; this is the object mockModel()
    // returns (see node_modules/eve/dist/src/evals/mock-model.js).
    expect(typeof smokeAgent.model).toBe("object");

    const model = smokeAgent.model as unknown as MinimalLanguageModel;
    const brief = JSON.stringify(japanA);

    // Step 1: no results yet -> the script requests the deterministic plan.
    const first = await model.doGenerate({ prompt: [userTurn(brief)] });
    const planCall = findToolCall(first, "generate_guide_plan");
    expect(planCall).toBeDefined();
    const planInput = JSON.parse(planCall!.input!) as { request: GuideRequest };
    expect(planInput.request.id).toBe(japanA.id);
    const planOutput = await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute(planInput, noCtx));

    // Step 2: plan result present, no answer yet -> the script parks on the
    // itinerary confirmation question.
    const second = await model.doGenerate({
      prompt: [userTurn(brief), toolResultTurn("generate_guide_plan", planOutput)],
    });
    const askCall = findToolCall(second, "ask_question");
    expect(askCall).toBeDefined();
    const askInput = JSON.parse(askCall!.input!) as { prompt: string; options: Array<{ id: string }> };
    expect(askInput.prompt).toMatch(/itinerario/i);
    expect(askInput.options.map((option) => option.id)).toEqual(["approve", "revise"]);

    // Resume: the family approves (the shape an inputResponses answer carries
    // once eve settles the paused ask_question call).
    const approval = { status: "answered", optionId: "approve" };

    // Step 3: approved -> the script drives the next deterministic pipeline tool.
    const third = await model.doGenerate({
      prompt: [
        userTurn(brief),
        toolResultTurn("generate_guide_plan", planOutput),
        toolResultTurn("ask_question", approval),
      ],
    });
    const mapCall = findToolCall(third, "compose_map");
    expect(mapCall).toBeDefined();
    expect(JSON.parse(mapCall!.input!)).toEqual({ jobId: japanA.id });
    const mapOutput = await resolveOutput<MapToolOutput>(composeMapTool.execute(JSON.parse(mapCall!.input!), noCtx));

    // Step 4: everything settled -> final progress summary naming the artifacts.
    const fourth = await model.doGenerate({
      prompt: [
        userTurn(brief),
        toolResultTurn("generate_guide_plan", planOutput),
        toolResultTurn("ask_question", approval),
        toolResultTurn("compose_map", mapOutput),
      ],
    });
    expect(fourth.finishReason.unified).toBe("stop");
    const finalText = findText(fourth) ?? "";
    expect(finalText).toContain(planOutput.planId);
    expect(finalText).toContain(mapOutput.artifactId);
    expect(finalText).toMatch(/Itinerario approvato/);
    expect(finalText).toMatch(/publish_guide/);
  });

  test("scripted turn refuses to run without a valid JSON guide brief", async () => {
    const model = smokeAgent.model as unknown as MinimalLanguageModel;
    const first = await model.doGenerate({ prompt: [userTurn("portami in Giappone")] });
    expect(findToolCall(first, "generate_guide_plan")).toBeUndefined();
    expect(findText(first) ?? "").toMatch(/JSON/);
  });

  test("scripted turn honors a 'revise' answer instead of continuing the pipeline", async () => {
    const model = smokeAgent.model as unknown as MinimalLanguageModel;
    const brief = JSON.stringify(japanA);
    const planOutput = await resolveOutput<PlanToolOutput>(generateGuidePlanTool.execute({ request: japanA }, noCtx));

    const revised = await model.doGenerate({
      prompt: [
        userTurn(brief),
        toolResultTurn("generate_guide_plan", planOutput),
        toolResultTurn("ask_question", { status: "answered", optionId: "revise" }),
      ],
    });
    expect(findToolCall(revised, "compose_map")).toBeUndefined();
    expect(findText(revised) ?? "").toMatch(/cambiare/);
  });

  test("unplanned job ids are rejected by downstream tools with actionable errors", async () => {
    await expect(composeMapTool.execute({ jobId: "job-never-planned" }, noCtx)).rejects.toThrow(/generate_guide_plan/);
    await expect(researchPlaceTool.execute({ jobId: "job-never-planned", name: "Roma" }, noCtx)).rejects.toThrow(/generate_guide_plan/);
  });
});
