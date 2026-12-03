import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { canReadFile } from "@/lib/services/files";
import { storage } from "@/lib/storage";

/**
 * Every file read goes through here so private documents (IDs, CVs, payment proofs) are
 * authorized per request. Responses are served with nosniff and a sandboxing CSP.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const file = await canReadFile(user, id);
  // 404 (not 403) so the existence of private files is not revealed.
  if (!file) return new NextResponse("Not found", { status: 404 });
  let body: Buffer;
  try {
    body = await storage().get(file.storageKey);
  } catch (e) {
    // Usually missing storage settings on this server (see Admin → Platform settings → System status).
    console.error("[files] could not read from storage:", e instanceof Error ? e.message.slice(0, 160) : "unknown error");
    return new NextResponse("This file is temporarily unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const isPublic = file.visibility === "PUBLIC";
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(body.length),
      "Content-Disposition": `inline; filename="${file.originalName.replace(/"/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      // A stored file never changes (new uploads get new ids), so public pictures can be cached for a day.
      "Cache-Control": isPublic ? "public, max-age=86400, immutable" : "private, no-store",
    },
  });
}
