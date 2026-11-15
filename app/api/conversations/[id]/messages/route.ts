import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { chatState, getMessages } from "@/lib/services/messaging";
import { AppError } from "@/lib/errors";

/**
 * Polled by the chat UI every few seconds (no realtime provider is configured): new messages plus
 * the other side's read time ("seen" ticks) and typing state. Access rules live in chatAccess().
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/conversations/[id]/messages">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const afterRaw = req.nextUrl.searchParams.get("after");
  const after = afterRaw ? new Date(afterRaw) : undefined;
  try {
    const [messages, state] = await Promise.all([getMessages(user, id, after && !Number.isNaN(after.getTime()) ? after : undefined), chatState(user, id)]);
    return NextResponse.json({ messages, state }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: 404 });
    throw e;
  }
}
