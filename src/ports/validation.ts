import type {
  ApprovedItinerary,
  GuidePlan,
  GuideRequest,
  MapBrief,
  ValidationReport,
} from "@/domain/contracts";

export type ContractValidator<T> = (value: unknown) => ValidationReport;

export interface ValidationPort {
  validateGuideRequest: ContractValidator<GuideRequest>;
  validateApprovedItinerary: ContractValidator<ApprovedItinerary>;
  validateGuidePlan: ContractValidator<GuidePlan>;
  validateMapBrief: ContractValidator<MapBrief>;
}
