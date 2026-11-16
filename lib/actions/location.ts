"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertRole } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/rate-limit";
import { stopSharingLocation, updateWorkerLocation } from "@/lib/services/location";

const pointSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100_000).nullable().optional() });

/** Worker shares/refreshes their live location (called on demand and by the background keeper). */
export async function updateMyLocationAction(input: { lat: number; lng: number; accuracy?: number | null }): Promise<{ ok: boolean; error?: string }> {
  try {
    const user = await assertRole("WORKER");
    await rateLimit(`location:${user.id}`, 60, 60 * 60);
    await updateWorkerLocation(user, pointSchema.parse(input));
    return { ok: true };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: "Invalid location." };
    throw e;
  }
}

export async function stopSharingLocationAction(): Promise<{ ok: boolean }> {
  const user = await assertRole("WORKER");
  await stopSharingLocation(user);
  revalidatePath("/dashboard/profile");
  return { ok: true };
}
