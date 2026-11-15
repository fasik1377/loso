import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { setTyping } from "@/lib/services/messaging";
import { rateLimit } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/http";
import { AppError } from "@/lib/errors";

/** "I'm typing" ping from the chat window (sent at most every few seconds while typing). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/conversations/[id]/typing">) {
  if (!isSameOrigin(req)) return new NextResponse(null, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id } = await ctx.params;
  try {
    await rateLimit(`typing:${user.id}`, 40, 60);
    await setTyping(user, id);
  } catch (e) {
    if (e instanceof AppError) return new NextResponse(null, { status: e.code === "RATE_LIMITED" ? 429 : 404 });
    throw e;
  }
  return new NextResponse(null, { status: 204 });
}
