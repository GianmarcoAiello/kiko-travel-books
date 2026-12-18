import { eveChannel } from "eve/channels/eve";
import { localDev, vercelOidc, type AuthFn } from "eve/channels/auth";
import { ClerkIdentityProvider } from "@/adapters/auth/clerk-identity-provider";
import { credentialFromRequest } from "@/application/services/route-auth";

// Ordered auth walk:
// 1. Browser users carry a Clerk session (Authorization Bearer or __session cookie).
// 2. The Next.js orchestrator drives this service server-to-server on Vercel; those
//    calls carry the deployment's Vercel OIDC token (see EveGenerationOrchestrator).
// 3. localDev() keeps `eve dev` working locally and skips on Vercel (fail-closed
//    in production, so nothing fabricates an identity).
const clerk = new ClerkIdentityProvider();
const clerkSession: AuthFn<Request> = async (request) => {
  const credential = credentialFromRequest(request);
  if (!credential) return null;
  const identity = await clerk.authenticate(credential);
  if (!identity) return null;
  return { authenticator: "clerk", principalId: identity.actorId, principalType: "user", attributes: {} };
};

export default eveChannel({
  auth: [clerkSession, vercelOidc(), localDev()],
});
