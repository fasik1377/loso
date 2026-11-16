import { describe, expect, it } from "vitest";
import { idNumberProblem, maskIdNumber, needsBackSide, normalizeIdNumber } from "@/lib/domain/national-id";
import { ASSIGNABLE_PERMISSIONS, PERMISSIONS, effectivePermissions, userCan } from "@/lib/domain/permissions";

describe("national ID rules", () => {
  it("normalizes and validates by type", () => {
    expect(normalizeIdNumber(" 1234-5678 9012 ")).toBe("123456789012");
    expect(idNumberProblem("FAYDA", "123456789012")).toBeNull();
    expect(idNumberProblem("FAYDA", "1234567890123456")).toBeNull();
    expect(idNumberProblem("FAYDA", "12345")).not.toBeNull();
    expect(idNumberProblem("PASSPORT", "EP1234567")).toBeNull();
    expect(idNumberProblem("PASSPORT", "1234")).not.toBeNull();
    expect(idNumberProblem("KEBELE_ID", "AB12345")).toBeNull();
  });
  it("needs both sides except for passports, and masks numbers", () => {
    expect(needsBackSide("FAYDA")).toBe(true);
    expect(needsBackSide("PASSPORT")).toBe(false);
    expect(maskIdNumber("9012")).toBe("••••••••9012");
    expect(maskIdNumber(null)).toBe("—");
  });
});

describe("staff privileges", () => {
  it("gives the super admin everything, always", () => {
    expect(effectivePermissions(["SUPER_ADMIN"], { customized: true, list: [] })).toEqual([...PERMISSIONS]);
  });
  it("uses exactly the privileges the super admin chose", () => {
    const p = effectivePermissions(["ADMIN"], { customized: true, list: ["admin.access", "support.chat", "roles.manage", "made.up"] });
    expect(p).toEqual(["admin.access", "support.chat"]); // roles.manage can't be handed out; unknown ignored
    expect(userCan({ roles: ["ADMIN"], permissions: p }, "payments.review")).toBe(false);
    expect(userCan({ roles: ["ADMIN"], permissions: p }, "support.chat")).toBe(true);
  });
  it("falls back to role defaults, and members have no privileges", () => {
    expect(effectivePermissions(["MODERATOR"])).toContain("content.moderate");
    expect(effectivePermissions(["MODERATOR"])).not.toContain("payments.review");
    expect(effectivePermissions(["WORKER", "CUSTOMER"])).toEqual([]);
    expect(ASSIGNABLE_PERMISSIONS).not.toContain("roles.manage");
  });
});
