export class ContractValidationError extends Error {
  readonly code: string = "CONTRACT_VALIDATION_FAILED";

  constructor(message: string) {
    super(message);
    this.name = "ContractValidationError";
  }
}

export class DomainTransitionError extends Error {
  readonly code = "INVALID_JOB_TRANSITION";

  constructor(status: string, event: string) {
    super(`invalid transition: ${status} -> ${event}`);
    this.name = "DomainTransitionError";
  }
}

export class ConcurrentTransitionError extends Error {
  readonly code = "JOB_VERSION_CONFLICT";
  constructor() { super("job version conflict"); this.name = "ConcurrentTransitionError"; }
}

export class QuotaExceededError extends Error {
  readonly code = "QUOTA_EXCEEDED";
  constructor(message: string) { super(message); this.name = "QuotaExceededError"; }
}

export class AuthorizationError extends Error {
  readonly code = "FORBIDDEN";
  constructor(message = "forbidden") { super(message); this.name = "AuthorizationError"; }
}

export class NotReadyError extends Error {
  readonly code = "ARTIFACT_NOT_READY";
  constructor(message = "artifact is not ready for download") { super(message); this.name = "NotReadyError"; }
}

export type ProviderFailureKind = "configuration" | "request" | "transient" | "timeout" | "invalid-output" | "unavailable";
export class ProviderError extends Error {
  readonly code = "PROVIDER_FAILURE";
  constructor(readonly kind: ProviderFailureKind, message: string, readonly providerRequestId?: string) { super(message); this.name = "ProviderError"; }
}

export class UnsupportedSchemaVersionError extends ContractValidationError {
  override readonly code: string = "UNSUPPORTED_SCHEMA_VERSION";

  constructor(schemaVersion: unknown) {
    super(`Unsupported or missing schema version: ${String(schemaVersion)}`);
    this.name = "UnsupportedSchemaVersionError";
  }
}
