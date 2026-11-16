"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Copy, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { ASSIGNABLE_PERMISSIONS, PERMISSION_INFO, defaultPermissionsFor, type Permission } from "@/lib/domain/permissions";
import { createStaffAction, type StaffActionResult } from "@/lib/actions/staff";
import { Alert, Button, cx } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/form";

type StaffAction = (prev: StaffActionResult | null, form: FormData) => Promise<StaffActionResult>;

const GROUPS = ["Access", "People", "Money", "Content", "Platform"] as const;

/** Grouped privilege checkboxes. "Admin area" is always on (required for any admin work). */
export function PermissionPicker({ value, onChange }: { value: Permission[]; onChange: (p: Permission[]) => void }) {
  const toggle = (p: Permission) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p]);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {GROUPS.map((g) => {
        const perms = ASSIGNABLE_PERMISSIONS.filter((p) => PERMISSION_INFO[p].group === g);
        if (!perms.length) return null;
        return (
          <fieldset key={g} className="rounded-xl border border-line p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">{g}</legend>
            <div className="space-y-2">
              {perms.map((p) => {
                const locked = p === "admin.access";
                const on = locked || value.includes(p);
                return (
                  <label key={p} className={cx("flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 text-sm hover:bg-canvas", locked && "cursor-default opacity-80")}>
                    <input type="checkbox" name="permissions" value={p} checked={on} disabled={locked} onChange={() => toggle(p)} className="mt-0.5 h-4 w-4 accent-brand" />
                    {locked && <input type="hidden" name="permissions" value={p} />}
                    <span>
                      <span className="block font-medium text-ink">{PERMISSION_INFO[p].label}</span>
                      <span className="block text-xs text-muted">{PERMISSION_INFO[p].description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

function ConfirmPasswordField() {
  return (
    <label className="block max-w-sm">
      <span className="mb-1 flex items-center gap-1.5 text-sm font-medium text-ink">
        <KeyRound className="h-4 w-4 text-muted" aria-hidden="true" /> Confirm with your password <span className="text-danger">*</span>
      </span>
      <input name="confirmPassword" type="password" autoComplete="current-password" required className={inputClass} />
      <span className="mt-1 block text-xs text-muted">Required for every change to admin accounts.</span>
    </label>
  );
}

function ResultPanel({ state }: { state: StaffActionResult | null }) {
  const [copied, setCopied] = useState(false);
  if (!state) return null;
  if (!state.ok) return <Alert tone="danger">{state.error}</Alert>;
  const c = state.credentials;
  return (
    <div className="space-y-3">
      <Alert tone="success">{state.message}</Alert>
      {c && (
        <div className="rounded-2xl border-2 border-dashed border-gold bg-gold-50 p-4">
          <p className="text-sm font-semibold text-ink">Sign-in details for {c.name || "this admin"} — shown only once</p>
          <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
            {c.phone && (
              <>
                <dt className="text-muted">Phone</dt>
                <dd className="font-mono text-ink">{c.phone}</dd>
              </>
            )}
            {c.username && (
              <>
                <dt className="text-muted">Username</dt>
                <dd className="font-mono text-ink">{c.username}</dd>
              </>
            )}
            <dt className="text-muted">Temporary password</dt>
            <dd className="flex items-center gap-2">
              <span className="font-mono text-base font-bold tracking-wider text-ink">{c.tempPassword}</span>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(c.tempPassword).then(() => setCopied(true))}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-card px-2 py-0.5 text-xs font-medium hover:bg-canvas"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" /> {copied ? "Copied" : "Copy"}
              </button>
            </dd>
          </dl>
          <p className="mt-2 text-xs text-muted">Give it in person or by a private message. They will be asked to choose their own password when they first sign in.</p>
        </div>
      )}
    </div>
  );
}

/** Generic staff-management form: shows result/credentials and always asks for the password. */
export function StaffActionForm({
  action,
  children,
  submitLabel,
  variant = "primary",
  confirmText,
  hidden = {},
}: {
  action: StaffAction;
  children?: ReactNode;
  submitLabel: string;
  variant?: "primary" | "gold" | "outline" | "danger";
  confirmText?: string;
  hidden?: Record<string, string>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className="space-y-4"
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <ConfirmPasswordField />
      <Button type="submit" variant={variant} disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} {submitLabel}
      </Button>
      <ResultPanel state={state} />
    </form>
  );
}

/** Role + privileges editor. Choosing a role loads that role's usual privileges as a starting point. */
export function RoleAndPermissions({ initialRole, initialPermissions }: { initialRole: "ADMIN" | "MODERATOR"; initialPermissions?: Permission[] }) {
  const [role, setRole] = useState(initialRole);
  const [perms, setPerms] = useState<Permission[]>(initialPermissions ?? defaultPermissionsFor(initialRole));
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Role</legend>
        <div className="flex flex-wrap gap-2">
          {(["ADMIN", "MODERATOR"] as const).map((r) => (
            <label key={r} className={cx("flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium", role === r ? "border-brand bg-brand-50 text-brand" : "border-line text-ink hover:bg-canvas")}>
              <input
                type="radio"
                name="role"
                value={r}
                checked={role === r}
                onChange={() => {
                  setRole(r);
                  setPerms(defaultPermissionsFor(r));
                }}
                className="sr-only"
              />
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {r === "ADMIN" ? "Admin" : "Moderator"}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">The role loads typical privileges; adjust them below.</p>
      </fieldset>
      <PermissionPicker value={perms} onChange={setPerms} />
    </div>
  );
}

export function CreateStaffForm() {
  return (
    <StaffActionForm action={createStaffAction} submitLabel="Create admin account" variant="gold">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink">Full name <span className="text-danger">*</span></span>
          <input name="fullName" required maxLength={100} className={inputClass} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink">Phone number <span className="text-danger">*</span></span>
          <input name="phone" type="tel" inputMode="tel" required placeholder="09XX XXX XXX" className={inputClass} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink">Email (optional)</span>
          <input name="email" type="email" maxLength={120} className={inputClass} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink">Username (optional)</span>
          <input name="username" maxLength={30} placeholder="e.g. abebe.admin" className={inputClass} />
        </label>
      </div>
      <RoleAndPermissions initialRole="ADMIN" />
    </StaffActionForm>
  );
}
