import { z } from "zod";
import { MVP_SCHEMA_VERSION } from "@/domain/contracts";

/**
 * Zod shapes used as structured-output contracts for AI Gateway generations.
 * They mirror src/domain/contracts.ts loosely (stringly fields where editorial
 * freedom is intended); deterministic contract enforcement still happens in
 * src/validation/contract-validators.ts after generation.
 */
export const tripStopSchema = z.object({ id: z.string(), label: z.string(), kind: z.string(), day: z.number().int().positive(), parentPlace: z.string().optional() });
export const tripRelationshipSchema = z.object({ from: z.string(), to: z.string(), kind: z.string() });

export const mapBriefSchema = z.object({
  schemaVersion: z.literal(MVP_SCHEMA_VERSION),
  id: z.string(),
  mapType: z.enum(["national-overview", "local-regional"]),
  labels: z.array(z.string()),
  markers: z.array(z.object({ id: z.string(), label: z.string(), stopId: z.string().optional() })),
  relationships: z.array(tripRelationshipSchema),
});

export const guideModuleSchema = z.object({
  id: z.string(),
  stopId: z.string().optional(),
  kind: z.string(),
  title: z.string(),
  content: z.string().optional(),
});
export const contentModulesSchema = z.array(guideModuleSchema).min(1);

export const assetRequirementSchema = z.object({
  schemaVersion: z.literal(MVP_SCHEMA_VERSION),
  id: z.string(),
  kind: z.string(),
  description: z.string(),
  stopId: z.string().optional(),
  artifactId: z.string().optional(),
  semanticSubject: z.string().optional(),
  styleVersion: z.string().optional(),
  outputKind: z.string().optional(),
  ageBand: z.string().optional(),
});

export const guidePlanSchema = z.object({
  schemaVersion: z.literal(MVP_SCHEMA_VERSION),
  id: z.string(),
  requestId: z.string().optional(),
  itineraryId: z.string().optional(),
  brandVersion: z.string().optional(),
  layoutVersion: z.string().optional(),
  mapBrief: mapBriefSchema,
  modules: contentModulesSchema,
  assets: z.array(assetRequirementSchema).min(1),
  finalMission: z.string().optional(),
});
