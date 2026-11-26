/**
 * Whether customers can find a worker (worker lists, search, home page and their public profile).
 * Mirrors publicWorkerWhere() in lib/services/workers.ts: keep the two in sync.
 */
export type VisibilityGap = "not_active" | "not_offering_services" | "no_national_id";

export const VISIBILITY_GAP_TEXT: Record<VisibilityGap, { admin: string; worker: string }> = {
  not_active: { admin: "the account is not active (approved) yet", worker: "your account is not approved yet" },
  not_offering_services: { admin: "“Offers services” is switched off (registered as job seeker only)", worker: "“I offer services to customers” is switched off in your profile" },
  no_national_id: { admin: "no National ID details saved on the profile", worker: "your National ID details are not saved on your profile" },
};

export function workerVisibility(w: { status: string; offersServices: boolean; nationalIdSubmittedAt: Date | null | undefined }): { visible: boolean; gaps: VisibilityGap[] } {
  const gaps: VisibilityGap[] = [];
  if (w.status !== "ACTIVE") gaps.push("not_active");
  if (!w.offersServices) gaps.push("not_offering_services");
  if (!w.nationalIdSubmittedAt) gaps.push("no_national_id");
  return { visible: gaps.length === 0, gaps };
}
