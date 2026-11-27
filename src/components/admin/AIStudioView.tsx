/**
 * AIStudioView — halaman admin "AI Studio" (/admin/ai-studio), Sprint 6.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Server component: membungkus konten dengan template admin bawaan Payload
 * (sidebar + header tetap tampil) dan membatasi akses ke Super Admin /
 * Content Editor. Isi interaktifnya ada di AIStudioClient.
 */

import React from "react";
import type { AdminViewServerProps } from "payload";
import { DefaultTemplate } from "@payloadcms/next/templates";
import { cmsRole } from "@/lib/access";
import { AIStudioClient } from "./AIStudioClient";

export function AIStudioView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult;
  const role = cmsRole(req.user);
  const allowed = role === "superAdmin" || role === "contentEditor";

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <div className="gutter--left gutter--right" style={{ paddingBlock: 32 }}>
        <h1 style={{ marginBottom: 8 }}>AI Studio</h1>
        <p style={{ opacity: 0.7, marginBottom: 24, maxWidth: 680 }}>
          Draf artikel Journal dan analisis katalog dengan AI (Groq). Semua hasil
          perlu ditinjau manusia — draf artikel tidak pernah langsung tayang.
          Terjemahan otomatis ID → EN ada di sidebar halaman edit Produk, Artikel,
          dan Halaman.
        </p>
        {allowed ? (
          <AIStudioClient />
        ) : (
          <p>Hanya Super Admin dan Content Editor yang dapat memakai AI Studio.</p>
        )}
      </div>
    </DefaultTemplate>
  );
}

export default AIStudioView;
