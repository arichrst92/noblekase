/**
 * Users Collection — CMS admin users
 *
 * 3 roles: superAdmin, contentEditor, seoAnalyst
 */

import type { CollectionConfig } from "payload";
import { cmsRole, isCmsUser, isSuperAdmin } from "@/lib/access";

export const Users: CollectionConfig = {
  slug: "users",
  auth: {
    tokenExpiration: 60 * 60 * 24 * 7, // 7 days
    maxLoginAttempts: 5,
    lockTime: 1000 * 60 * 30, // 30 minutes lock after 5 failed attempts
    cookies: {
      sameSite: "Lax",
      secure: process.env.NODE_ENV === "production",
    },
  },
  admin: {
    useAsTitle: "name",
    defaultColumns: ["name", "email", "role", "lastLogin"],
    group: "System",
  },
  access: {
    // KEAMANAN: semua aturan di sini WAJIB memastikan yang login adalah akun
    // admin CMS (collection "users"), bukan pelanggan. Pelanggan id 1 dan
    // super admin id 1 punya id yang sama — tanpa isCmsUser(), pelanggan bisa
    // membaca & mengubah email/password admin lewat /api/users/1.
    //
    // Least privilege: super admin melihat semua user; peran lain hanya
    // dirinya sendiri (mencegah kebocoran daftar email antar-pengguna CMS).
    read: ({ req: { user } }) => {
      if (!isCmsUser(user)) return false;
      if (cmsRole(user) === "superAdmin") return true;
      return { id: { equals: user.id } };
    },
    create: isSuperAdmin,
    update: ({ req: { user } }) => {
      if (!isCmsUser(user)) return false;
      // Super admin can edit anyone
      if (cmsRole(user) === "superAdmin") return true;
      // Peran lain hanya dirinya sendiri — dibatasi lewat Where (bukan
      // perbandingan id manual) supaya berlaku juga untuk update massal.
      return { id: { equals: user.id } };
    },
    delete: isSuperAdmin,
    // Admin panel access — inline karena signature lebih ketat (boolean only, no Where)
    admin: ({ req: { user } }) => isCmsUser(user),
  },
  fields: [
    {
      name: "name",
      type: "text",
      required: true,
    },
    {
      name: "role",
      type: "select",
      required: true,
      defaultValue: "contentEditor",
      options: [
        { label: "Super Admin", value: "superAdmin" },
        { label: "Content Editor", value: "contentEditor" },
        { label: "SEO Analyst", value: "seoAnalyst" },
      ],
      access: {
        // Only Super Admin can change roles
        update: ({ req: { user } }) => cmsRole(user) === "superAdmin",
      },
      admin: {
        description: "Super Admin: full access. Content Editor: konten + produk. SEO Analyst: laporan SEO + edit meta.",
      },
    },
    {
      name: "lastLogin",
      type: "date",
      admin: {
        readOnly: true,
        position: "sidebar",
      },
    },
  ],
  hooks: {
    afterLogin: [
      async ({ user, req }) => {
        // Penting: teruskan `req` agar update ikut transaksi login yang sama.
        // Tanpa `req`, update memakai transaksi baru dan deadlock dengan
        // transaksi login (login stuck / menggantung).
        await req.payload.update({
          collection: "users",
          id: user.id,
          data: { lastLogin: new Date().toISOString() },
          req,
        });
      },
    ],
  },
};
