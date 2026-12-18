// verifyToken is imported from @clerk/backend (the SDK @clerk/nextjs/server
// re-exports) because the eve agent runtime loads this module through Node's ESM
// loader, which cannot execute @clerk/nextjs's extensionless ESM output.
import { verifyToken } from "@clerk/backend";
import type { Identity, IdentityProvider } from "./identity-provider";

/**
 * Verifies Clerk session tokens (from the Authorization Bearer header or the
 * __session cookie) against Clerk and maps the verified subject to the actor id.
 *
 * The Clerk SDK is the only boundary touched: verification failures and SDK
 * errors both resolve to null (fail closed) so callers map to 401, never a crash.
 */
export class ClerkIdentityProvider implements IdentityProvider {
  async authenticate(credential: string): Promise<Identity | null> {
    try {
      const secretKey = process.env.CLERK_SECRET_KEY;
      // The index-level verifyToken is wrapped with withLegacyReturn: on success
      // it resolves to the flat claims object itself (azp, sub, ...), NOT
      // `{ data }` — errors throw instead. Read `sub` from the top level.
      const claims = (await verifyToken(credential, secretKey ? { secretKey } : {})) as unknown as { sub?: string };
      return claims?.sub ? { actorId: claims.sub } : null;
    } catch {
      return null;
    }
  }
}
