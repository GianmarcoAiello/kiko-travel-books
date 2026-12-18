export type CleanupArtifact = {
  id: string;
  storageKey: string;
  expiresAt: string;
  referenced: boolean;
  activeJob: boolean;
  deletedAt?: string;
};

export type CleanupPage = { artifacts: CleanupArtifact[]; nextCursor?: string };

export interface CleanupArtifactCatalog {
  /** Legacy single-page adapter contract. */
  listExpired(now: Date): Promise<CleanupArtifact[]>;
  /** Preferred bounded pagination contract. */
  listExpiredPage?(now: Date, options: { limit: number; cursor?: string }): Promise<CleanupPage>;
  /** Atomically rechecks eligibility and claims an artifact for deletion. */
  claimForCleanup?(id: string, now: Date): Promise<CleanupArtifact | undefined>;
  /** Re-read metadata for adapters without an atomic claim operation. */
  get(id: string): Promise<CleanupArtifact | undefined>;
  /** Persist deletion state so repeated cleanup runs are idempotent. */
  markDeleted?(id: string, deletedAt: string): Promise<void>;
}

export interface CleanupBlobStore { delete(storageKey: string): Promise<void>; }
export type CleanupOptions = { pageSize?: number; dependencies?: { catalog: CleanupArtifactCatalog; blobStore: CleanupBlobStore } };
export type CleanupReport = { deleted: string[]; skipped: string[]; errors: Array<{ artifactId: string; message: string }> };

let dependencies: CleanupOptions["dependencies"];
export function configureCleanup(input: NonNullable<CleanupOptions["dependencies"]>): void { dependencies = input; }

export async function cleanupUnreferencedArtifacts(now: Date, options: CleanupOptions = {}): Promise<CleanupReport> {
  // Snapshot dependencies so a reconfiguration cannot change an in-flight invocation.
  const deps = options.dependencies ?? dependencies;
  if (!deps) throw new Error("cleanup dependencies are not configured");
  if (options.pageSize !== undefined && (!Number.isInteger(options.pageSize) || options.pageSize < 1)) {
    throw new Error("cleanup page size must be a positive integer");
  }
  const report: CleanupReport = { deleted: [], skipped: [], errors: [] };
  const pageSize = options.pageSize ?? readPageSize();
  let cursor: string | undefined;
  do {
    const page = deps.catalog.listExpiredPage
      ? await deps.catalog.listExpiredPage(now, { limit: pageSize, ...(cursor ? { cursor } : {}) })
      : { artifacts: await deps.catalog.listExpired(now) };
    for (const candidate of page.artifacts) {
      let current: CleanupArtifact | undefined;
      try {
        current = deps.catalog.claimForCleanup
          ? await deps.catalog.claimForCleanup(candidate.id, now)
          : await deps.catalog.get(candidate.id);
      } catch (error) {
        report.errors.push({ artifactId: candidate.id, message: messageOf(error) });
        continue;
      }
      if (!current || current.deletedAt || current.referenced || current.activeJob || !isExpired(current.expiresAt, now)) {
        report.skipped.push(candidate.id);
        continue;
      }
      try {
        await deps.blobStore.delete(current.storageKey);
        await deps.catalog.markDeleted?.(current.id, now.toISOString());
        report.deleted.push(current.id);
      } catch (error) {
        report.errors.push({ artifactId: current.id, message: messageOf(error) });
      }
    }
    cursor = page.nextCursor;
    if (!deps.catalog.listExpiredPage) break;
  } while (cursor);
  return report;
}

function isExpired(expiresAt: string, now: Date): boolean {
  const timestamp = Date.parse(expiresAt);
  return Number.isFinite(timestamp) && timestamp <= now.getTime();
}
function readPageSize(): number {
  const configured = Number.parseInt(process.env.CLEANUP_PAGE_SIZE ?? "100", 10);
  return Number.isInteger(configured) && configured > 0 ? configured : 100;
}
function messageOf(error: unknown): string { return error instanceof Error ? error.message : "cleanup failed"; }
