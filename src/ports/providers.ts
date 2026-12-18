import type { ApprovedItinerary, AssetRequirement, ContentModule, GuidePlan } from "@/domain/contracts";

export type EditorialRules = { language: "it"; ageBand: "6-8"; focus: string[]; maxWordsPerModule?: number };
export type PlaceInput = { name: string; country?: string; stopId?: string };
export type SourceReference = { title: string; url: string; retrievedAt: string };
export type ResearchResult = { place: string; summary: string; facts: string[]; sources: SourceReference[]; warnings: string[]; providerRequestId?: string };
export type ResearchBundle = { results: ResearchResult[] };
export type ImageOutput = { mimeType: "image/png" | "image/jpeg" | "image/webp"; data: Uint8Array; width: number; height: number; providerRequestId?: string };
export interface GuidePlanner { createPlan(input: { itinerary: ApprovedItinerary; rules: EditorialRules }): Promise<GuidePlan> }
export interface ContentComposer { compose(input: { plan: GuidePlan; research: ResearchBundle }): Promise<ContentModule[]> }
export interface ResearchProvider { resolvePlace(input: PlaceInput): Promise<ResearchResult> }
export interface ImageProvider { generate(input: { requirement: AssetRequirement; idempotencyKey: string }): Promise<ImageOutput> }
export type StructuredModelRuntime = { generate<T>(input: { system: string; user: string; schema: unknown; requestId: string }): Promise<{ value: T; providerRequestId?: string }> };
