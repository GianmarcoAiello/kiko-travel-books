import type { GuideRequest } from "@/domain/contracts";
import { validateGuideRequest } from "@/validation/contract-validators";
import type { ValidationReport } from "@/domain/contracts";

/**
 * Deterministic completion of a parent's guide brief into a full MVP
 * GuideRequest contract. Parents supply (at minimum) a destination; everything
 * else is app-owned so that no LLM ever invents identifiers or contract fields.
 *
 * The completed `id` is stable, lowercase, and path-safe (it keys the agent's
 * generation session and must never break artifact namespace segments), so a
 * client-supplied valid id is kept and anything missing or unsafe falls back
 * to the app job id.
 */
export function completeGuideRequest(payload: unknown, jobId: string): GuideRequest {
  const brief = (typeof payload === "object" && payload !== null ? payload : {}) as Record<string, unknown>;
  const destination = typeof brief.destination === "string" ? brief.destination.trim() : "";
  if (!destination) {
    return rejected({ destination: typeof brief.destination === "string" ? brief.destination : undefined }, "destination is required and must be a non-empty string");
  }

  // A client may supply a full contract: keep its valid path-safe id, otherwise
  // key everything on the app job id.
  const clientWantsFullContract = brief.collection === "kiko-travel-books" || brief.trip !== undefined || brief.language !== undefined;
  const requestedId = typeof brief.id === "string" ? brief.id : "";
  const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(requestedId) ? requestedId : jobId;

  const candidate: GuideRequest = clientWantsFullContract
    ? { ...(brief as unknown as GuideRequest), id }
    : {
        schemaVersion: "v1",
        id,
        collection: "kiko-travel-books",
        destination,
        language: "it",
        ageBand: "6-8",
        format: "A4",
        activityProfile: "standard",
        tripDuration: 3,
        trip: {
          days: 3,
          stops: [{ id: "main", label: destination, kind: "city", day: 1 }],
          relationships: [],
        },
        editorialFocus: ["first-explorer"],
      };

  const report = validateGuideRequest(candidate);
  if (report.status === "failed") return rejected(candidate, report.issues.map((i) => `${i.code} at ${i.path}: ${i.message}`).join("; "));

  // Un-parkable destinations would flow into artifact namespaces downstream:
  // the trip stop labels are the only free-form fields left, and they are
  // content (never path segments), so the completed contract is always
  // namespace-safe by construction.
  return candidate;
}

function rejected(candidate: Record<string, unknown>, reason: string): never {
  const report: ValidationReport = { status: "failed", issues: [{ code: "BRIEF_INCOMPLETE", path: "$", message: reason, severity: "error" }] };
  throw new GuideBriefError(report, candidate);
}

export class GuideBriefError extends Error {
  constructor(readonly report: ValidationReport, readonly candidate: Record<string, unknown>) {
    super(`guide brief rejected: ${report.issues.map((i) => i.message).join("; ")}`);
    this.name = "GuideBriefError";
  }
}
