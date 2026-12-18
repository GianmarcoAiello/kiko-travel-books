import type { TripRelationship, ValidationIssue, ValidationReport } from "@/domain/contracts";
import { MVP_SCHEMA_VERSION } from "@/domain/contracts";

const issue = (code: string, path: string, message: string, severity: ValidationIssue["severity"] = "error"): ValidationIssue => ({ code, path, message, severity });
const report = (issues: ValidationIssue[]): ValidationReport => ({ status: issues.some((item) => item.severity === "error") ? "failed" : issues.length ? "needs-revision" : "passed", issues });
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const id = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);

function base(value: unknown): ValidationIssue[] {
  if (!record(value)) return [issue("INVALID_CONTRACT", "$", "Contract must be an object")];
  const issues: ValidationIssue[] = [];
  if (value.schemaVersion !== MVP_SCHEMA_VERSION) issues.push(issue(value.schemaVersion === undefined ? "SCHEMA_VERSION_REQUIRED" : "SCHEMA_VERSION_UNSUPPORTED", "schemaVersion", `MVP contracts must use ${MVP_SCHEMA_VERSION}`));
  if (!id(value.id)) issues.push(issue("ID_INVALID", "id", "id must be a stable lowercase identifier"));
  return issues;
}
function relationships(value: unknown, path: string, stops: Set<string>): ValidationIssue[] {
  if (!Array.isArray(value)) return [issue("RELATIONSHIPS_INVALID", path, "relationships must be an array")];
  const issues: ValidationIssue[] = [], seen = new Set<string>();
  value.forEach((raw, n) => {
    const p = `${path}[${n}]`;
    if (!record(raw) || !id(raw.from) || !id(raw.to) || !text(raw.kind)) { issues.push(issue("RELATIONSHIP_INVALID", p, "relationship requires lowercase from/to IDs and a kind")); return; }
    if (!stops.has(raw.from)) issues.push(issue("RELATIONSHIP_ENDPOINT_UNKNOWN", `${p}.from`, "relationship endpoint does not match a stop"));
    if (!stops.has(raw.to)) issues.push(issue("RELATIONSHIP_ENDPOINT_UNKNOWN", `${p}.to`, "relationship endpoint does not match a stop"));
    const key = `${raw.from}|${raw.to}|${raw.kind}`; if (seen.has(key)) issues.push(issue("RELATIONSHIP_DUPLICATE", p, "relationship must be unique")); seen.add(key);
  }); return issues;
}
function trip(value: unknown): ValidationIssue[] {
  if (!record(value)) return [issue("TRIP_INVALID", "trip", "trip must be an object")];
  const issues: ValidationIssue[] = [];
  if (!Number.isInteger(value.days) || (value.days as number) < 1) issues.push(issue("TRIP_DAYS_INVALID", "trip.days", "trip.days must be a positive integer"));
  if (!Array.isArray(value.stops) || value.stops.length === 0) { issues.push(issue("STOPS_REQUIRED", "trip.stops", "At least one approved stop is required")); return issues; }
  const ids = new Set<string>();
  const parentPlaces: Array<{ path: string; value: string }> = [];
  value.stops.forEach((raw, n) => {
    const p = `trip.stops[${n}]`;
    if (!record(raw) || !id(raw.id) || !text(raw.label) || !text(raw.kind) || !Number.isInteger(raw.day) || (raw.day as number) < 1) { issues.push(issue("STOP_INVALID", p, "stop requires lowercase id, label, kind, and positive integer day")); return; }
    if (ids.has(raw.id)) issues.push(issue("STOP_DUPLICATE", `${p}.id`, "stop IDs must be unique")); ids.add(raw.id);
    if (raw.parentPlace !== undefined) {
      if (!id(raw.parentPlace)) issues.push(issue("PARENT_PLACE_INVALID", `${p}.parentPlace`, "parentPlace must be a stable lowercase stop ID"));
      else parentPlaces.push({ path: `${p}.parentPlace`, value: raw.parentPlace });
    }
  });
  for (const parent of parentPlaces) {
    if (!ids.has(parent.value)) issues.push(issue("PARENT_PLACE_UNKNOWN", parent.path, "parentPlace must reference an existing stop ID"));
  }
  issues.push(...relationships(value.relationships, "trip.relationships", ids)); return issues;
}
function request(value: unknown): ValidationIssue[] {
  const issues = base(value); if (!record(value)) return issues;
  if (value.collection !== "kiko-travel-books") issues.push(issue("COLLECTION_UNSUPPORTED", "collection", "MVP requests must use the kiko-travel-books collection"));
  if (value.language !== "it") issues.push(issue("LANGUAGE_UNSUPPORTED", "language", "MVP requests must use Italian (it)"));
  if (value.ageBand !== "6-8") issues.push(issue("AGE_BAND_UNSUPPORTED", "ageBand", "MVP requests must use age band 6-8"));
  if (value.format !== "A4") issues.push(issue("FORMAT_UNSUPPORTED", "format", "MVP requests must use A4 format"));
  if (value.activityProfile !== "standard") issues.push(issue("ACTIVITY_PROFILE_UNSUPPORTED", "activityProfile", "MVP requests must use the standard activity profile"));
  if (!text(value.destination)) issues.push(issue("DESTINATION_REQUIRED", "destination", "destination is required"));
  if (value.tripDuration !== 3) issues.push(issue("TRIP_DURATION_INVALID", "tripDuration", "MVP trips must last 3 days"));
  if (!strings(value.editorialFocus)) issues.push(issue("EDITORIAL_FOCUS_INVALID", "editorialFocus", "editorialFocus must be an array of strings"));
  issues.push(...trip(value.trip)); if (record(value.trip) && value.trip.days !== 3) issues.push(issue("TRIP_DURATION_INVALID", "trip.days", "MVP trips must last 3 days")); return issues;
}
export function validateGuideRequest(value: unknown): ValidationReport { return report(request(value)); }
export function validateApprovedItinerary(value: unknown): ValidationReport { return report(request(value)); }
function optionalId(value: unknown): boolean {
  return value === undefined || id(value);
}

function guideModules(value: unknown): ValidationIssue[] {
  if (!Array.isArray(value) || value.length === 0) return [issue("MODULES_REQUIRED", "modules", "GuidePlan must include modules")];
  const issues: ValidationIssue[] = [];
  value.forEach((raw, n) => {
    const path = `modules[${n}]`;
    if (!record(raw) || !id(raw.id) || !optionalId(raw.stopId) || !text(raw.kind) || !text(raw.title) || (raw.content !== undefined && !text(raw.content))) {
      issues.push(issue("MODULE_INVALID", path, "module requires lowercase id, kind, and title"));
    }
  });
  return issues;
}

function assetRequirements(value: unknown): ValidationIssue[] {
  if (!Array.isArray(value) || value.length === 0) return [issue("ASSETS_REQUIRED", "assets", "GuidePlan must include asset requirements")];
  const issues: ValidationIssue[] = [];
  value.forEach((raw, n) => {
    const path = `assets[${n}]`;
    if (!record(raw) || raw.schemaVersion !== MVP_SCHEMA_VERSION || !id(raw.id) || !text(raw.kind) || !text(raw.description) || !optionalId(raw.stopId) || !optionalId(raw.artifactId)) {
      issues.push(issue("ASSET_INVALID", path, "asset requires v1 schema, lowercase id, kind, and description"));
    }
  });
  return issues;
}

export function validateMapBrief(value: unknown): ValidationReport {
  const issues = base(value); if (!record(value)) return report(issues);
  if (value.mapType !== "national-overview" && value.mapType !== "local-regional") issues.push(issue("MAP_TYPE_INVALID", "mapType", "mapType must be a supported MVP map type"));
  if (!strings(value.labels) || value.labels.length === 0) issues.push(issue("MAP_LABELS_REQUIRED", "labels", "Map must define labels"));
  if (!Array.isArray(value.markers) || value.markers.length === 0) issues.push(issue("MAP_MARKERS_REQUIRED", "markers", "Map must define markers"));
  const markerIds = new Set<string>();
  const markerStopPlaces: Array<{ path: string; value: string }> = [];
  if (Array.isArray(value.markers)) value.markers.forEach((raw, n) => {
    if (!record(raw) || !id(raw.id) || !text(raw.label) || !optionalId(raw.stopId)) {
      issues.push(issue("MAP_MARKER_INVALID", `markers[${n}]`, "marker requires lowercase id and label with an optional lowercase stopId"));
    } else {
      if (markerIds.has(raw.id)) issues.push(issue("MAP_MARKER_DUPLICATE", `markers[${n}].id`, "marker IDs must be unique"));
      markerIds.add(raw.id);
      if (typeof raw.stopId === "string") markerStopPlaces.push({ path: `markers[${n}].stopId`, value: raw.stopId });
    }
  });
  for (const markerStop of markerStopPlaces) {
    if (!markerIds.has(markerStop.value)) issues.push(issue("MAP_MARKER_STOP_UNKNOWN", markerStop.path, "marker stopId must reference an existing marker ID"));
  }
  issues.push(...relationships(value.relationships, "relationships", markerIds)); return report(issues);
}
export function validateGuidePlan(value: unknown): ValidationReport {
  const issues = base(value); if (!record(value)) return report(issues);
  if (!record(value.mapBrief)) issues.push(issue("MAP_BRIEF_REQUIRED", "mapBrief", "GuidePlan must include a map brief")); else issues.push(...validateMapBrief(value.mapBrief).issues);
  issues.push(...guideModules(value.modules));
  issues.push(...assetRequirements(value.assets));
  return report(issues);
}
export function hasRelationship(items: TripRelationship[], from: string, to: string, kind: string): boolean { return items.some((r) => r.from === from && r.to === to && r.kind === kind); }
export function validateJapanFixture(value: unknown): ValidationReport {
  const issues = request(value); if (!record(value)) return report(issues); if (value.destination !== "Japan") issues.push(issue("DESTINATION_INVALID", "destination", "Fixture destination must be Japan"));
  if (!record(value.trip) || !Array.isArray(value.trip.stops) || !Array.isArray(value.trip.relationships)) return report(issues);
  const ids = new Set(value.trip.stops.filter(record).map((s) => s.id).filter(id)); const rs = value.trip.relationships.filter(record) as unknown as TripRelationship[];
  if (ids.has("arashiyama") || ids.has("nara")) {
    for (const x of ["kyoto", "arashiyama", "nara"]) if (!ids.has(x)) issues.push(issue("JAPAN_B_STOP_REQUIRED", "trip.stops", `Japan B requires ${x}`));
    for (const [a, b, k] of [["kyoto", "arashiyama", "local-excursion"], ["kyoto", "nara", "journey"]] as const) if (!hasRelationship(rs, a, b, k)) issues.push(issue("JAPAN_B_RELATIONSHIP_REQUIRED", "trip.relationships", `Japan B requires ${a} to ${b} ${k}`));
  } else if (ids.has("tokyo") || ids.has("kyoto")) {
    for (const x of ["tokyo", "kyoto"]) if (!ids.has(x)) issues.push(issue("JAPAN_A_STOP_REQUIRED", "trip.stops", `Japan A requires ${x}`));
    if (!hasRelationship(rs, "tokyo", "kyoto", "journey")) issues.push(issue("JAPAN_A_RELATIONSHIP_REQUIRED", "trip.relationships", "Japan A requires tokyo to kyoto journey"));
  } else {
    issues.push(issue("JAPAN_FIXTURE_INVALID", "trip.stops", "Fixture must match a supported Japan MVP itinerary"));
  }
  return report(issues);
}
