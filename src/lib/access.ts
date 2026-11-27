/**
 * Access control helpers untuk Payload collections
 *
 * 3 roles: superAdmin, contentEditor, seoAnalyst
 *
 * PENTING (audit keamanan): project ini punya DUA collection auth —
 * `users` (admin CMS) dan `customers` (pelanggan toko). `req.user` bisa berisi
 * salah satunya. Karena keduanya memakai id numerik berurutan, pelanggan id 1
 * dan super admin id 1 punya id yang SAMA. Maka setiap pengecekan "ini admin?"
 * WAJIB memastikan `user.collection === "users"` — jangan pernah hanya
 * `Boolean(user)` atau membandingkan id saja.
 *
 * Dibuat oleh: PT Solusi Inovasi Bangsa
 */

import type { Access, FieldAccess } from "payload";

export type Role = "superAdmin" | "contentEditor" | "seoAnalyst";

/** Minimal shape user yang dipakai pengecekan akses. */
type AnyAuthUser = {
  id: string | number;
  email?: string;
  role?: Role;
  collection?: string;
};

/** Slug collection admin CMS. */
export const ADMIN_COLLECTION = "users";

/** True hanya bila user adalah akun admin CMS (bukan pelanggan). */
export function isCmsUser(user: unknown): user is AnyAuthUser {
  return Boolean(
    user && (user as AnyAuthUser).collection === ADMIN_COLLECTION,
  );
}

/** Role admin CMS, atau undefined untuk pelanggan/anonim. */
export function cmsRole(user: unknown): Role | undefined {
  return isCmsUser(user) ? user.role : undefined;
}

/** Hanya akun admin CMS yang login (peran apa pun). */
export const isAuthenticated: Access = ({ req: { user } }) => isCmsUser(user);

/** Only Super Admin */
export const isSuperAdmin: Access = ({ req: { user } }) =>
  cmsRole(user) === "superAdmin";

/** Super Admin OR Content Editor */
export const isAdminOrEditor: Access = ({ req: { user } }) => {
  const role = cmsRole(user);
  return role === "superAdmin" || role === "contentEditor";
};

/** Super Admin OR SEO Analyst (can read SEO meta) */
export const isAdminOrSEO: Access = ({ req: { user } }) => {
  const role = cmsRole(user);
  return role === "superAdmin" || role === "seoAnalyst";
};

/**
 * Publik & pelanggan hanya melihat dokumen published; admin CMS melihat semua
 * (termasuk draft). Sebelumnya pelanggan yang login ikut melihat draft.
 */
export const isPublishedOrAdmin: Access = ({ req: { user } }) => {
  if (isCmsUser(user)) return true;
  return {
    status: { equals: "published" },
  };
};

/** Field-level access: only Super Admin can edit */
export const fieldSuperAdminOnly: FieldAccess = ({ req: { user } }) =>
  cmsRole(user) === "superAdmin";
