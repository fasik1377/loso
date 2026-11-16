"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { getCurrentUser } from "@/lib/auth/session";
import { assertRole } from "@/lib/auth/guards";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { normalizePhone, formatPhone } from "@/lib/phone";
import { PREFERRED_TIMES, createJobLead, updateLeadStatus } from "@/lib/services/leads";
import { parsePoint } from "@/lib/domain/geo";
import { safeAction } from "./safe";

export interface CallRequestResult {
  ok: boolean;
  error?: string;
  /** The worker's number, when their privacy setting allows it. */
  phone?: string | null;
  phoneDisplay?: string | null;
  workerName?: string;
  serviceRequestId?: string | null;
  busy?: boolean;
  callerPhone?: string;
}

const callSchema = z.object({
  workerId: z.string().min(1).max(40),
  categoryId: z.string().max(40).optional().transform((v) => v || undefined),
  description: z.string().trim().min(10, "Describe the job in a few words (at least 10 characters).").max(500),
  preferredTime: z.enum(PREFERRED_TIMES).optional().or(z.literal("").transform(() => undefined)),
  name: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  lat: z.string().max(20).optional(),
  lng: z.string().max(20).optional(),
});

/** "Call for a job": works without an account. Rate-limited per network and per phone number. */
export async function requestCallAction(form: FormData): Promise<CallRequestResult> {
  try {
    const d = callSchema.parse(Object.fromEntries(form));
    const viewer = await getCurrentUser();
    await rateLimit(`calllead:ip:${await clientIp()}`, 12, 60 * 60);
    const callerPhone = viewer?.status === "ACTIVE" ? viewer.phone : normalizePhone(d.phone ?? "");
    if (callerPhone) await rateLimit(`calllead:phone:${callerPhone}`, 8, 24 * 60 * 60);
    if (!viewer && form.get("consent") !== "1") throw new AppError("Please agree to share your name and phone number with the worker.");
    const r = await createJobLead(viewer, { ...d, location: parsePoint(d.lat, d.lng) ?? undefined });
    return { ok: true, phone: r.phone, phoneDisplay: r.phone ? formatPhone(r.phone) : null, workerName: r.workerName, serviceRequestId: r.serviceRequestId, busy: r.busy, callerPhone: callerPhone ? formatPhone(callerPhone) : undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Please check the form." };
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Worker marks a call request as contacted / hired / not a fit. */
export async function updateLeadAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const worker = await assertRole("WORKER");
    const id = z.string().min(1).max(40).parse(form.get("id"));
    const status = z.enum(["CONTACTED", "HIRED", "DECLINED"]).parse(form.get("status"));
    await updateLeadStatus(worker, id, status);
    revalidatePath("/dashboard/leads");
    return { ok: true, message: status === "HIRED" ? "Marked as hired. The customer can follow the job and rate you when it's done." : "Updated." };
  });
}
