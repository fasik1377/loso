import { connection } from "next/server";
import { indexNowKey } from "@/lib/search-indexing";

/** IndexNow ownership proof: Bing and other engines fetch this to confirm the key belongs to looso.et. */
export async function GET() {
  await connection(); // read the key at request time, not build time
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
