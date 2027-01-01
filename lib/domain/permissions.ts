import type { Role } from "@/lib/generated/prisma";

/**
 * Staff permissions. Centralized here so every server action/route checks the same map.
 * SUPER_ADMIN implicitly has everything; ADMIN and MODERATOR are least-privilege subsets.
 */
export const PERMISSIONS = [
  "admin.access",
  "users.view",
  "users.manage", // suspend / reactivate, reset passwords, edit details
  "users.delete", // permanently delete member accounts (not in any role default)
  "members.create", // register workers, companies and customers on their behalf (agents)
  "roles.manage", // grant/revoke staff roles (super admin only)
  "verifications.review",
  "payments.review",
  "content.moderate", // jobs, reviews, messages after report, companies
  "jobs.post", // publish vacancies on behalf of employers
  "reports.handle",
  "taxonomy.manage", // categories, skills, locations
  "ads.manage",
  "settings.manage",
  "audit.view",
  "data.export",
  "support.chat", // answer members in the support inbox
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS,
  ADMIN: [
    "admin.access",
    "users.view",
    "users.manage",
    "verifications.review",
    "payments.review",
    "content.moderate",
    "jobs.post",
    "reports.handle",
    "taxonomy.manage",
    "ads.manage",
    "audit.view",
    "data.export",
    "support.chat",
  ],
  MODERATOR: ["admin.access", "users.view", "verifications.review", "content.moderate", "reports.handle", "support.chat"],
  AGENT: ["admin.access", "members.create"],
  WORKER: [],
  CUSTOMER: [],
  EMPLOYER: [],
};

export const STAFF_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN", "MODERATOR", "AGENT"];
/** Staff roles the super admin can give and take away (never SUPER_ADMIN). */
export const MANAGED_STAFF_ROLES = ["ADMIN", "MODERATOR", "AGENT"] as const;
export type ManagedStaffRole = (typeof MANAGED_STAFF_ROLES)[number];
export const STAFF_ROLE_INFO: Record<ManagedStaffRole, { label: string; description: string }> = {
  ADMIN: { label: "Admin", description: "Runs the platform day to day: approvals, payments, content and more." },
  MODERATOR: { label: "Moderator", description: "Reviews identities, content and reports." },
  AGENT: { label: "Agent", description: "Registers workers, companies and customers in the field. Sees only the members they registered." },
};
export function isManagedStaffRole(r: Role): r is ManagedStaffRole {
  return (MANAGED_STAFF_ROLES as readonly Role[]).includes(r);
}
export const MEMBER_ROLES: readonly Role[] = ["WORKER", "CUSTOMER", "EMPLOYER"];

export function permissionsFor(roles: readonly Role[]): Set<Permission> {
  return new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r]));
}

export function hasPermission(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r].includes(permission));
}

/** Human labels for the super admin's privilege editor, grouped by area. */
export const PERMISSION_INFO: Record<Permission, { label: string; description: string; group: "Access" | "People" | "Money" | "Content" | "Platform" }> = {
  "admin.access": { label: "Admin area", description: "Can open the admin dashboard at all (required for any other privilege).", group: "Access" },
  "users.view": { label: "View users", description: "See member accounts and their details.", group: "People" },
  "users.manage": { label: "Manage users", description: "Ban, reactivate and reject accounts, reset passwords, edit details, sign users out.", group: "People" },
  "users.delete": { label: "Delete users", description: "Permanently delete member accounts and all their data. Cannot be undone.", group: "People" },
  "verifications.review": { label: "Verify identities", description: "Review ID and company documents, approve accounts, see National ID details.", group: "People" },
  "members.create": { label: "Register members", description: "Add worker, company and customer accounts on someone's behalf. Each one is listed as registered by this admin.", group: "People" },
  "support.chat": { label: "Support chat", description: "Answer members in the support inbox.", group: "People" },
  "payments.review": { label: "Review payments", description: "Confirm or reject registration fee payments and see payment proofs.", group: "Money" },
  "ads.manage": { label: "Advertisements", description: "Create, edit, delete and moderate ads and sponsored jobs.", group: "Money" },
  "content.moderate": { label: "Moderate content", description: "Jobs, companies, reviews and reported messages.", group: "Content" },
  "jobs.post": { label: "Post jobs", description: "Publish vacancies on behalf of employers.", group: "Content" },
  "reports.handle": { label: "Handle reports", description: "Investigate and resolve reports from members.", group: "Content" },
  "taxonomy.manage": { label: "Categories & locations", description: "Edit service categories, skills and areas.", group: "Platform" },
  "settings.manage": { label: "Platform settings", description: "Registration fee, payment instructions, support contacts.", group: "Platform" },
  "audit.view": { label: "Audit log", description: "See the record of all staff and system actions.", group: "Platform" },
  "data.export": { label: "Export data", description: "Download data exports.", group: "Platform" },
  "roles.manage": { label: "Manage admins", description: "Super admin only: create admins and change their privileges.", group: "Access" },
};

/** Privileges a super admin can hand out to other staff ("roles.manage" stays super-admin only). */
export const ASSIGNABLE_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter((p) => p !== "roles.manage");

export function defaultPermissionsFor(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

/**
 * The privileges a user actually has. The super admin always has everything. Other staff use the
 * exact set the super admin chose for them (when customized), otherwise their role's defaults.
 * Members have none.
 */
export function effectivePermissions(roles: readonly Role[], custom?: { customized: boolean | null; list: readonly string[] }): Permission[] {
  if (roles.includes("SUPER_ADMIN")) return [...PERMISSIONS];
  if (!isStaff(roles)) return [];
  if (custom?.customized) return ASSIGNABLE_PERMISSIONS.filter((p) => custom.list.includes(p));
  return [...permissionsFor(roles)];
}

/** Permission check against a signed-in user (uses their effective, possibly customized privileges). */
export function userCan(user: { roles: readonly Role[]; permissions?: readonly Permission[] }, permission: Permission): boolean {
  return user.permissions ? user.permissions.includes(permission) : hasPermission(user.roles, permission);
}

export function isStaff(roles: readonly Role[]): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r));
}

/**
 * Only a super admin may grant/revoke staff roles, and nobody may change their own roles.
 * Granting SUPER_ADMIN through the UI is not allowed at all (use the CLI bootstrap script).
 */
export function canAssignRole(actorRoles: readonly Role[], actorId: string, targetId: string, role: Role): boolean {
  if (actorId === targetId) return false;
  if (role === "SUPER_ADMIN") return false;
  return actorRoles.includes("SUPER_ADMIN");
}
