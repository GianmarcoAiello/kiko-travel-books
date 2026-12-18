import { NextResponse } from "next/server";
import { artifactCatalog, blobStore, downloadSecret } from "../../runtime";
import { requireActor } from "@/application/services/route-auth";
import { verifyDownloadReference } from "@/adapters/storage/protected-download";

export const runtime = "nodejs";

type Context = { params: Promise<{ jobId: string }> };

export async function GET(request: Request, contextRoute: Context) {
  // Authentication runs before anything else about the request is evaluated, so
  // anonymous callers learn nothing — not even whether a reference is well-formed.
  let actorId: string;
  try {
    actorId = await requireActor(request);
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { jobId } = await contextRoute.params;
    const url = new URL(request.url);
    const artifactId = url.searchParams.get("artifact");
    const exp = Number(url.searchParams.get("exp"));
    const signature = url.searchParams.get("sig");
    if (!artifactId || !signature || !Number.isInteger(exp)) return NextResponse.json({ error: "invalid download reference" }, { status: 400 });
    if (exp * 1000 < Date.now()) return NextResponse.json({ error: "download reference expired" }, { status: 403 });
    const manifest = await artifactCatalog.getManifest(artifactId);
    // Missing artifact, job-id mismatch, and non-owner all return the same 404:
    // holding artifactId+jobId reveals nothing about other actors' artifacts, so a
    // non-owner cannot use the status or signature checks as an availability oracle.
    if (!manifest || manifest.jobId !== jobId || manifest.ownerId !== actorId) return NextResponse.json({ error: "not found" }, { status: 404 });
    // Lifecycle gate: only available artifacts are distributable, so quarantining
    // or deleting an artifact stops its download references immediately.
    if (manifest.status !== "available") return NextResponse.json({ error: "not found" }, { status: 404 });
    // The signature is computed over the manifest's own storage key, so a valid
    // signature proves the reference was issued for exactly this artifact's bytes.
    // The secret is sourced once in the composition root, shared with the
    // signing blob adapter.
    if (!verifyDownloadReference({ jobId, artifactId, storageKey: manifest.storageKey, exp }, signature, downloadSecret)) {
      return NextResponse.json({ error: "invalid download signature" }, { status: 403 });
    }
    // Bytes are read through the composed blob store, so the route works in
    // both the real blob and the memory fallback compositions.
    const content = await blobStore.get(manifest.storageKey);
    // The adapter materializes bytes from response.arrayBuffer(), so the backing
    // buffer is a real ArrayBuffer; the cast only satisfies BodyInit's variance.
    return new Response(content as Uint8Array<ArrayBuffer>, {
      headers: {
        "Content-Type": manifest.contentType,
        "Content-Length": String(content.byteLength),
        "Content-Disposition": `attachment; filename="${manifest.storageKey.split("/").pop() ?? artifactId}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch { return NextResponse.json({ error: "download failed" }, { status: 500 }); }
}
