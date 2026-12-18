import { ClerkIdentityProvider } from "@/adapters/auth/clerk-identity-provider";
import type { IdentityProvider } from "@/adapters/auth/identity-provider";

// Env-conditional identity policy: verify real Clerk sessions whenever the Clerk
// secret key is present; only in their absence (local dev / tests) fall back to the
// placeholder x-actor-id header, whose value is the claimed actor id as before.
// While Clerk is configured the placeholder header is deliberately not consulted,
// so a caller can never fake an identity by naming one (no silent fake-auth).

const clerkProvider = new ClerkIdentityProvider();

const placeholderProvider: IdentityProvider = {
  async authenticate(credential) {
    return credential ? { actorId: credential } : null;
  },
};

/** Extracts the session credential: Authorization Bearer token first, then __session cookie. */
export function credentialFromRequest(request: Request): string | null {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer) return bearer;
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const [name, ...value] = part.trim().split("=");
    if (name === "__session") return value.join("=") || null;
  }
  return null;
}

/** Resolves the authenticated actor for a route request, or throws "unauthorized". */
export async function requireActor(request: Request): Promise<string> {
  const credential = credentialFor(request);
  const identity = credential ? await identityProvider().authenticate(credential) : null;
  if (!identity) throw new Error("unauthorized");
  return identity.actorId;
}

function identityProvider(): IdentityProvider {
  return process.env.CLERK_SECRET_KEY ? clerkProvider : placeholderProvider;
}

function credentialFor(request: Request): string | null {
  return process.env.CLERK_SECRET_KEY ? credentialFromRequest(request) : request.headers.get("x-actor-id")?.trim() || null;
}
