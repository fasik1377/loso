import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { ASSISTANT_GUIDE, assistantCurrentValues } from "@/lib/assistant/knowledge";
import { faqAnswer } from "@/lib/assistant/faq";

/**
 * Website assistant: visitors ask questions about Looso and get a streamed plain-text answer.
 * No account needed. Conversations are not stored or logged.
 */
const MODEL = "claude-opus-5-5";

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(1500) }))
    .min(1)
    .max(20)
    .refine((m) => m[m.length - 1]!.role === "user", "The last message must be the visitor's question.")
    .refine((m) => m.every((x, i) => i === 0 || x.role !== m[i - 1]!.role), "Messages must alternate."),
});

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

const text = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  try {
    await rateLimit(`assistant:${await clientIp()}`, 30, 10 * 60); // 30 questions per 10 minutes per visitor
  } catch (e) {
    if (e instanceof AppError) return text("You've asked a lot of questions in a short time. Please wait a few minutes and try again.", 429);
    throw e;
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return text(parsed.error.issues[0]?.message ?? "Please type a question.", 400);
  // Keep the request small: the last 10 messages, starting with a visitor question.
  let messages: Anthropic.MessageParam[] = parsed.data.messages.slice(-10);
  if (messages[0]?.role !== "user") messages = messages.slice(1);

  const settings = await getSettings();
  const question = parsed.data.messages[parsed.data.messages.length - 1]!.content;
  // No Claude API key configured: answer from the built-in Looso questions and answers.
  if (!process.env.ANTHROPIC_API_KEY) return text(faqAnswer(question, settings), 200);
  const stream = anthropic().beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" }, // short chat answers
      // If a safety check declines the question, the API retries it on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [
        { type: "text", text: ASSISTANT_GUIDE, cache_control: { type: "ephemeral" } },
        { type: "text", text: assistantCurrentValues(settings) },
      ],
      messages,
    },
    { signal: req.signal },
  );

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let wrote = false;
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
            wrote = true;
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal" && !wrote) {
          controller.enqueue(encoder.encode("Sorry, I can't help with that. I can answer questions about using Looso."));
        }
      } catch (e) {
        if (!req.signal.aborted) {
          // If the AI service fails before answering, fall back to the built-in answers.
          const msg = wrote
            ? e instanceof Anthropic.RateLimitError
              ? "The assistant is busy right now. Please try again in a minute."
              : "Sorry, something went wrong. Please try again, or use the Help center."
            : faqAnswer(question, settings);
          // Status only: never log what the visitor wrote.
          console.error("[assistant] request failed:", e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : e instanceof Error ? e.name : "unknown");
          controller.enqueue(encoder.encode((wrote ? "\n\n" : "") + msg));
        }
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
