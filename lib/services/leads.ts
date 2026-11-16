import "server-only";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { notify } from "@/lib/notifications";
import { normalizePhone } from "@/lib/phone";
import type { SessionUser } from "@/lib/auth/session";
import { canSeeContact, publicWorkerWhere } from "./workers";
import { transitionServiceRequest } from "./service-requests";

/**
 * "Call for a job": anyone (no account needed) tells a worker what job they need and gets the
 * worker's number if the worker allows calls, or a call-back otherwise. Signed-in customers also
 * get a normal service request, so they can chat, track the job and rate the worker afterwards.
 */

export interface LeadInput {
  workerId: string;
  categoryId?: string;
  description: string;
  preferredTime?: string;
  name?: string;
  phone?: string;
  /** Caller's current location, only if they chose to share it (for directions). */
  location?: { lat: number; lng: number };
}

export const PREFERRED_TIMES = ["Today", "Tomorrow", "This week", "Flexible"] as const;

export async function createJobLead(viewer: SessionUser | null, input: LeadInput) {
  const worker = await db.workerProfile.findFirst({
    where: { userId: input.workerId, ...publicWorkerWhere() },
    select: {
      userId: true,
      availability: true,
      user: { select: { fullName: true, phone: true, profile: { select: { phoneVisibility: true } } } },
      services: { where: { active: true }, select: { categoryId: true, title: true, category: { select: { name: true } } } },
    },
  });
  if (!worker) throw notFound("This worker is not available right now.");
  if (viewer?.id === worker.userId) throw forbidden("You can't send a request to yourself.");
  const service = input.categoryId ? worker.services.find((s) => s.categoryId === input.categoryId) : undefined;
  if (input.categoryId && !service) throw new AppError("Choose one of this worker's services.");

  const signedIn = viewer?.status === "ACTIVE" ? viewer : null;
  const name = signedIn?.fullName ?? input.name?.trim();
  const phone = signedIn?.phone ?? normalizePhone(input.phone ?? "");
  if (!name || name.length < 2) throw new AppError("Enter your name so the worker knows who is calling.");
  if (!phone) throw new AppError("Enter a valid Ethiopian phone number, e.g. 0911 234 567.");

  // One open request per caller and worker: a repeat updates it instead of spamming the worker.
  const recent = await db.jobLead.findFirst({
    where: { workerId: worker.userId, customerPhone: phone, status: { in: ["NEW", "CONTACTED"] }, createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } },
    select: { id: true, serviceRequestId: true },
  });

  let serviceRequestId = recent?.serviceRequestId ?? null;
  // Signed-in customers also get a tracked service request (chat, status, rating afterwards).
  if (signedIn && service && !serviceRequestId && signedIn.roles.includes("CUSTOMER")) {
    const sr = await db.serviceRequest.create({
      data: {
        customerId: signedIn.id,
        workerId: worker.userId,
        categoryId: service.categoryId,
        title: `${service.title || service.category.name} (call request)`,
        description: input.description,
        status: "REQUESTED",
        customerLat: input.location?.lat ?? null,
        customerLng: input.location?.lng ?? null,
      },
      select: { id: true },
    });
    serviceRequestId = sr.id;
  }

  const data = {
    customerId: signedIn?.id ?? null,
    customerName: name,
    customerPhone: phone,
    categoryId: service?.categoryId ?? null,
    description: input.description,
    preferredTime: input.preferredTime ?? null,
    customerLat: input.location?.lat ?? null,
    customerLng: input.location?.lng ?? null,
    serviceRequestId,
  };
  const lead = recent ? await db.jobLead.update({ where: { id: recent.id }, data }) : await db.jobLead.create({ data: { workerId: worker.userId, ...data } });

  if (!recent) {
    await notify({
      userId: worker.userId,
      type: "SERVICE_REQUEST",
      title: `New call request from ${name}`,
      body: `${service ? `${service.category.name}: ` : ""}${input.description.slice(0, 120)}${input.preferredTime ? ` · ${input.preferredTime}` : ""}`,
      link: "/dashboard/leads",
    });
  }

  // The number is shown only as the worker's privacy setting allows (PUBLIC = anyone).
  const visibility = worker.user.profile?.phoneVisibility ?? "CONNECTIONS";
  const showPhone = await canSeeContact(signedIn, worker.userId, visibility);
  return {
    leadId: lead.id,
    phone: showPhone ? worker.user.phone : null,
    workerName: worker.user.fullName,
    serviceRequestId,
    busy: worker.availability !== "AVAILABLE",
  };
}

/** The worker's call requests, newest first. */
export async function listLeads(workerId: string) {
  const leads = await db.jobLead.findMany({ where: { workerId }, orderBy: { createdAt: "desc" }, take: 100 });
  const cats = await db.serviceCategory.findMany({ where: { id: { in: leads.map((l) => l.categoryId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  return leads.map((l) => ({ ...l, categoryName: cats.find((c) => c.id === l.categoryId)?.name ?? null }));
}

export async function countNewLeads(workerId: string): Promise<number> {
  return db.jobLead.count({ where: { workerId, status: "NEW" } });
}

/**
 * Worker updates a call request. "Hired" accepts the linked service request (so the job can be
 * started, finished and rated); "Not a fit" declines it. The caller is notified if they have an account.
 */
export async function updateLeadStatus(worker: SessionUser, id: string, status: "CONTACTED" | "HIRED" | "DECLINED") {
  const lead = await db.jobLead.findUnique({ where: { id } });
  if (!lead || lead.workerId !== worker.id) throw notFound();
  if (lead.status === status) throw conflict("Already updated.");
  await db.jobLead.update({ where: { id }, data: { status } });
  if (lead.serviceRequestId) {
    const sr = await db.serviceRequest.findUnique({ where: { id: lead.serviceRequestId }, select: { status: true } });
    if (sr?.status === "REQUESTED" && status === "HIRED") await transitionServiceRequest(worker, lead.serviceRequestId, "accept");
    if (sr?.status === "REQUESTED" && status === "DECLINED") await transitionServiceRequest(worker, lead.serviceRequestId, "decline", "Not available for this job (after the call).");
  }
  if (lead.customerId && status === "HIRED" && !lead.serviceRequestId) {
    await notify({ userId: lead.customerId, type: "SERVICE_REQUEST", title: `${worker.fullName} confirmed your job`, link: "/dashboard/service-requests" });
  }
}

/**
 * When someone signs up as a customer, their earlier call requests (same phone) are linked to the
 * account and turned into tracked service requests, so they can chat and rate the worker.
 */
export async function claimLeadsForPhone(userId: string, phone: string): Promise<number> {
  const leads = await db.jobLead.findMany({ where: { customerPhone: phone, OR: [{ customerId: null }, { customerId: { isSet: false } }] } });
  for (const l of leads) {
    let serviceRequestId = l.serviceRequestId;
    if (!serviceRequestId && l.categoryId && l.status !== "DECLINED") {
      const sr = await db.serviceRequest.create({
        data: {
          customerId: userId,
          workerId: l.workerId,
          categoryId: l.categoryId,
          title: "Job arranged by phone",
          description: l.description,
          customerLat: l.customerLat,
          customerLng: l.customerLng,
          status: l.status === "HIRED" ? "ACCEPTED" : "REQUESTED",
          ...(l.status === "HIRED" ? { acceptedAt: new Date() } : {}),
        },
        select: { id: true },
      });
      serviceRequestId = sr.id;
    }
    await db.jobLead.update({ where: { id: l.id }, data: { customerId: userId, serviceRequestId } });
  }
  if (leads.length) {
    await notify({ userId, type: "SERVICE_REQUEST", title: "We linked your earlier call requests", body: "You can now chat with the worker, follow the job and rate them when it's done.", link: "/dashboard/service-requests" });
  }
  return leads.length;
}
