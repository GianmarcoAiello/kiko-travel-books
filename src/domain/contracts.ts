export const MVP_SCHEMA_VERSION = "v1" as const;

export type SchemaVersion = typeof MVP_SCHEMA_VERSION;
export type GuideFormat = "A4";
export type StopKind = string;

export type TripStop = { id: string; label: string; kind: StopKind; day: number; parentPlace?: string };
export type TripRelationship = { from: string; to: string; kind: string };
export type Trip = { days: number; stops: TripStop[]; relationships: TripRelationship[] };
export type BaseGuideRequest = { schemaVersion: SchemaVersion; id: string; collection: "kiko-travel-books"; destination: string; language: "it"; ageBand: "6-8"; format: GuideFormat; activityProfile: "standard"; tripDuration: number; trip: Trip; editorialFocus: string[] };
export type GuideRequest = BaseGuideRequest;
export type ApprovedItinerary = BaseGuideRequest & { approvalId?: string; approvedAt?: string };
export type GuideModule = { id: string; stopId?: string; kind: "information" | "activity" | "mission" | string; title: string; content?: string };
export type GuidePlan = { schemaVersion: SchemaVersion; id: string; requestId?: string; itineraryId?: string; brandVersion?: string; layoutVersion?: string; mapBrief: MapBrief; modules: GuideModule[]; assets: AssetRequirement[]; finalMission?: string };

export type AssetPrintConstraints = { minWidth?: number; minHeight?: number; minResolutionDpi?: number; maxFileSizeBytes?: number; requiresAlpha?: boolean };
export type ContentModule = GuideModule;
export type AssetRequirement = {
  schemaVersion: SchemaVersion; id: string; kind: string; description: string; stopId?: string; artifactId?: string;
  semanticSubject?: string; styleVersion?: string; outputKind?: string; ageBand?: string; printConstraints?: AssetPrintConstraints;
};
export type MapBrief = { schemaVersion: SchemaVersion; id: string; mapType: "national-overview" | "local-regional"; labels: string[]; markers: Array<{ id: string; label: string; stopId?: string }>; relationships: TripRelationship[]; width?: number; height?: number; navigationUse?: false };
export type ValidationIssue = { code: string; path: string; message: string; severity: "error" | "warning" };
export type ValidationReport = { status: "passed" | "failed" | "needs-revision"; issues: ValidationIssue[] };
