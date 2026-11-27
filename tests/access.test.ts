/**
 * Access control: pelanggan TIDAK PERNAH boleh dianggap admin CMS, walau id-nya
 * sama dengan id admin (regresi celah pengambilalihan akun admin).
 */
import { describe, expect, it } from "vitest";
import {
  cmsRole,
  isAdminOrEditor,
  isCmsUser,
  isPublishedOrAdmin,
  isSuperAdmin,
} from "@/lib/access";

const req = (user: unknown) => ({ req: { user } }) as never;
const admin = { id: 1, collection: "users", role: "superAdmin" };
const editor = { id: 2, collection: "users", role: "contentEditor" };
const customer = { id: 1, collection: "customers" };
const spoofed = { id: 1, collection: "customers", role: "superAdmin" };

describe("access", () => {
  it("mengenali admin CMS", () => {
    expect(isCmsUser(admin)).toBe(true);
    expect(cmsRole(admin)).toBe("superAdmin");
    expect(isSuperAdmin(req(admin))).toBe(true);
    expect(isAdminOrEditor(req(editor))).toBe(true);
  });

  it("menolak pelanggan, termasuk yang id-nya sama dengan admin", () => {
    expect(isCmsUser(customer)).toBe(false);
    expect(isSuperAdmin(req(customer))).toBe(false);
    expect(isAdminOrEditor(req(customer))).toBe(false);
  });

  it("menolak pelanggan yang membawa field role palsu", () => {
    expect(cmsRole(spoofed)).toBeUndefined();
    expect(isSuperAdmin(req(spoofed))).toBe(false);
  });

  it("pelanggan & anonim hanya melihat konten published", () => {
    const published = { status: { equals: "published" } };
    expect(isPublishedOrAdmin(req(null))).toEqual(published);
    expect(isPublishedOrAdmin(req(customer))).toEqual(published);
    expect(isPublishedOrAdmin(req(admin))).toBe(true);
  });
});
