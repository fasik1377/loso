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
    const message = e instanceof Error ? e.message : "";
    console.error("[files] could not read from storage:", message.slice(0, 160) || "unknown error");
    // A short, secret-free reason so the cause can be seen from the outside (e.g. "storage not configured").
    const reason = /not set|disabled in production/i.test(message)
      ? "storage settings are missing on this server"
      : /\((401|403)\)/.test(message)
        ? "storage credentials were rejected"
        : /\(404\)/.test(message)
          ? "file not found in storage (check CLOUDINARY_FOLDER)"
          : "storage could not be reached";
    return new NextResponse(`This file is temporarily unavailable: ${reason}.`, { status: 503, headers: { "Cache-Control": "no-store", "X-Storage-Error": reason } });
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
