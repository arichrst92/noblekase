/**
 * AITranslateButton — field UI di sidebar edit dokumen: "Terjemahkan ke EN".
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Koleksi & ID dibaca dari URL admin (/admin/collections/<slug>/<id>) agar
 * komponen tidak bergantung pada paket internal UI Payload. Dokumen harus
 * sudah tersimpan; hasil terjemahan ditulis ke locale English — ganti locale
 * di pojok kanan atas admin untuk meninjaunya.
 */

"use client";

import React, { useState } from "react";

function docFromPath(): { collection: string; id: string } | null {
  if (typeof window === "undefined") return null;
  const m = /\/admin\/collections\/([^/]+)\/([^/?#]+)/.exec(
    window.location.pathname,
  );
  if (!m || m[2] === "create") return null;
  return { collection: m[1], id: decodeURIComponent(m[2]) };
}

export function AITranslateButton() {
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run() {
    const doc = docFromPath();
    if (!doc) {
      setMsg({ ok: false, text: "Simpan dokumen dulu sebelum menerjemahkan." });
      return;
    }
    if (
      !window.confirm(
        "Terjemahkan isi Bahasa Indonesia ke English?\n\nSimpan perubahan yang belum disimpan dulu — halaman akan dimuat ulang setelah selesai.",
      )
    )
      return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/ai/admin/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...doc, overwrite }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Gagal (${res.status})`);
      if (!data.translatedStrings) {
        setMsg({
          ok: true,
          text: "Semua field English sudah terisi — tidak ada yang diterjemahkan. Centang 'Timpa' untuk menerjemahkan ulang.",
        });
      } else {
        setMsg({
          ok: true,
          text: `${data.translatedStrings} teks diterjemahkan. Ganti locale ke English untuk meninjau.`,
        });
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Gagal." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        border: "1px solid var(--theme-elevation-150)",
        borderRadius: 6,
        padding: 12,
        marginBottom: 16,
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
        AI · Terjemahkan ke English
      </div>
      <label style={{ display: "flex", gap: 6, fontSize: 12, marginBottom: 8 }}>
        <input
          type="checkbox"
          checked={overwrite}
          onChange={(e) => setOverwrite(e.target.checked)}
        />
        Timpa terjemahan yang sudah ada
      </label>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        style={{
          padding: "6px 12px",
          borderRadius: 4,
          border: "none",
          background: "#F15A24",
          color: "#fff",
          fontSize: 13,
          cursor: "pointer",
          opacity: busy ? 0.6 : 1,
        }}
      >
        {busy ? "Menerjemahkan…" : "Terjemahkan ID → EN"}
      </button>
      {msg && (
        <p
          style={{
            fontSize: 12,
            marginTop: 8,
            color: msg.ok ? "inherit" : "#c0392b",
          }}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}

export default AITranslateButton;
