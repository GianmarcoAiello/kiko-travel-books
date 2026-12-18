import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { verifyTokenMock } = vi.hoisted(() => ({ verifyTokenMock: vi.fn() }));

// Controller ruling: the Clerk SDK boundary is mocked — no live Clerk calls in this suite.
vi.mock("@clerk/backend", () => ({ verifyToken: verifyTokenMock }));

import { ClerkIdentityProvider } from "@/adapters/auth/clerk-identity-provider";
import { credentialFromRequest, requireActor } from "@/application/services/route-auth";

const SECRET = "sk_test_clerk_identity_suite";
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.session-jwt";

beforeEach(() => { verifyTokenMock.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("ClerkIdentityProvider", () => {
  const provider = new ClerkIdentityProvider();

  it("maps a verified session token to its user id as the actor id", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockResolvedValue({ sub: "user_2AbCdEf" });
    await expect(provider.authenticate(TOKEN)).resolves.toEqual({ actorId: "user_2AbCdEf" });
  });

  it("verifies with the configured secret key, not a caller-controlled claim", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockResolvedValue({ sub: "user_2AbCdEf" });
    await provider.authenticate(TOKEN);
    expect(verifyTokenMock).toHaveBeenCalledWith(TOKEN, { secretKey: SECRET });
  });

  it("returns null for a token that fails verification", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockRejectedValue(new Error("Token verification failed"));
    await expect(provider.authenticate(TOKEN)).resolves.toBeNull();
  });

  it("returns null when the verified token carries no subject", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockResolvedValue({});
    await expect(provider.authenticate(TOKEN)).resolves.toBeNull();
  });

  it("fails closed when the SDK throws unexpectedly", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockImplementation(() => {
      throw new Error("jwks unreachable");
    });
    await expect(provider.authenticate(TOKEN)).resolves.toBeNull();
  });
});

describe("credentialFromRequest", () => {
  it("extracts a Bearer session token from the Authorization header", () => {
    const request = new Request("http://localhost", { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(credentialFromRequest(request)).toBe(TOKEN);
  });

  it("extracts the __session cookie for same-origin browser calls", () => {
    const request = new Request("http://localhost", { headers: { cookie: `other=1; __session=${TOKEN}` } });
    expect(credentialFromRequest(request)).toBe(TOKEN);
  });

  it("prefers the Authorization header over the cookie", () => {
    const request = new Request("http://localhost", {
      headers: { authorization: `Bearer ${TOKEN}`, cookie: "__session=stale-token" },
    });
    expect(credentialFromRequest(request)).toBe(TOKEN);
  });

  it("returns null when no credential is presented", () => {
    expect(credentialFromRequest(new Request("http://localhost"))).toBeNull();
  });
});

describe("requireActor with Clerk configured", () => {
  it("resolves the actor id from a verified Bearer session token", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockResolvedValue({ sub: "user_owner" });
    const request = new Request("http://localhost", { headers: { authorization: `Bearer ${TOKEN}` } });
    await expect(requireActor(request)).resolves.toBe("user_owner");
  });

  it("resolves the actor id from a verified __session cookie", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockResolvedValue({ sub: "user_owner" });
    const request = new Request("http://localhost", { headers: { cookie: `__session=${TOKEN}` } });
    await expect(requireActor(request)).resolves.toBe("user_owner");
  });

  it("rejects an invalid session token", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    verifyTokenMock.mockRejectedValue(new Error("expired"));
    const request = new Request("http://localhost", { headers: { authorization: `Bearer ${TOKEN}` } });
    await expect(requireActor(request)).rejects.toThrow("unauthorized");
  });

  it("never trusts the placeholder header while Clerk is configured (no silent fake-auth)", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    const request = new Request("http://localhost", { headers: { "x-actor-id": "someone-else" } });
    await expect(requireActor(request)).rejects.toThrow("unauthorized");
    expect(verifyTokenMock).not.toHaveBeenCalled();
  });

  it("rejects a request with no credential", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", SECRET);
    await expect(requireActor(new Request("http://localhost"))).rejects.toThrow("unauthorized");
  });
});

describe("requireActor without Clerk keys (placeholder fallback)", () => {
  it("resolves the actor id from the placeholder header", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", "");
    const request = new Request("http://localhost", { headers: { "x-actor-id": "alice" } });
    await expect(requireActor(request)).resolves.toBe("alice");
  });

  it("rejects a request without the placeholder header", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", "");
    await expect(requireActor(new Request("http://localhost"))).rejects.toThrow("unauthorized");
  });
});
