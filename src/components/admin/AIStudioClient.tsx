/**
 * AIStudioClient — form Blog Draft AI & Market Intel di /admin/ai-studio.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Memakai REST admin (cookie sesi admin terkirim otomatis) dan endpoint
 * /api/ai/admin/*. Gaya mengikuti variabel CSS tema admin Payload.
 */

"use client";

import React, { useEffect, useState } from "react";

const card: React.CSSProperties = {
  border: "1px solid var(--theme-elevation-150)",
  borderRadius: 8,
  padding: 20,
  marginBottom: 24,
  background: "var(--theme-elevation-0)",
  maxWidth: 820,
};
const input: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--theme-elevation-200)",
  borderRadius: 4,
  background: "var(--theme-input-bg, var(--theme-elevation-0))",
  color: "var(--theme-text)",
  fontSize: 14,
  marginBottom: 12,
};
const label: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  opacity: 0.75,
  marginBottom: 4,
};
const button: React.CSSProperties = {
  padding: "8px 16px",
  borderRadius: 4,
  border: "none",
  background: "#F15A24",
  color: "#fff",
  fontSize: 14,
  cursor: "pointer",
};

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Gagal (${res.status})`);
  return data;
}

function BlogDraftPanel() {
  const [topic, setTopic] = useState("");
  const [keywords, setKeywords] = useState("");
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ title: string; editUrl: string } | null>(null);

  useEffect(() => {
    fetch("/api/article-categories?limit=100&depth=0", { credentials: "include" })
      .then((r) => r.json())
      .then((d) =>
        setCategories(
          (d?.docs ?? []).map((c: any) => ({ id: c.id, name: c.name ?? c.title ?? String(c.id) })),
        ),
      )
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const data = await postJson("/api/ai/admin/blog-draft", {
        topic,
        keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean),
        ...(categoryId ? { categoryId: Number(categoryId) } : {}),
      });
      setResult({ title: data.title, editUrl: data.editUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={card}>
      <h2 style={{ marginTop: 0 }}>Draf artikel Journal</h2>
      <p style={{ opacity: 0.7, fontSize: 13 }}>
        AI menulis draf (Bahasa Indonesia) berstatus <strong>AI Draft — Pending Review</strong>.
        Produk yang disebut hanya diambil dari katalog. Cover sementara memakai foto produk
        terkait — ganti saat meninjau.
      </p>
      <form onSubmit={submit}>
        <label style={label}>Topik</label>
        <input
          style={input}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="mis. Cara memilih charger GaN untuk laptop dan HP sekaligus"
          required
          minLength={5}
          maxLength={200}
        />
        <label style={label}>Kata kunci (opsional, pisahkan koma)</label>
        <input
          style={input}
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          placeholder="charger gan, fast charging, 65w"
        />
        <label style={label}>Kategori</label>
        <select style={input} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">(kategori pertama)</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="submit" style={{ ...button, opacity: busy ? 0.6 : 1 }} disabled={busy}>
          {busy ? "Menulis draf… (±30 detik)" : "Buat draf"}
        </button>
      </form>
      {error && <p style={{ color: "#c0392b", marginTop: 12 }}>{error}</p>}
      {result && (
        <p style={{ marginTop: 12 }}>
          ✓ Draf dibuat: <a href={result.editUrl}>{result.title}</a> — tinjau, ganti cover,
          lalu ubah status ke Published bila sudah layak.
        </p>
      )}
    </section>
  );
}

function MarketIntelPanel() {
  const [question, setQuestion] = useState("");
  const [days, setDays] = useState(90);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<string>("");
  const [meta, setMeta] = useState<string>("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setReport("");
    try {
      const data = await postJson("/api/ai/admin/market-intel", { question, days });
      setReport(data.report);
      setMeta(
        `${data.meta.products} produk · ${data.meta.paidOrders} order lunas · ${data.meta.days} hari · ${data.meta.model}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={card}>
      <h2 style={{ marginTop: 0 }}>Market Intel (katalog & penjualan)</h2>
      <p style={{ opacity: 0.7, fontSize: 13 }}>
        Analisis dari data kita sendiri: harga, stok, dan penjualan order lunas. AI dilarang
        mengarang data pasar/kompetitor — bila datanya kurang, laporan akan mengatakannya.
      </p>
      <form onSubmit={submit}>
        <label style={label}>Pertanyaan (opsional)</label>
        <input
          style={input}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="mis. Produk mana yang perlu restock bulan ini?"
          maxLength={500}
        />
        <label style={label}>Periode penjualan (hari)</label>
        <select style={input} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[30, 90, 180, 365].map((d) => (
            <option key={d} value={d}>
              {d} hari
            </option>
          ))}
        </select>
        <button type="submit" style={{ ...button, opacity: busy ? 0.6 : 1 }} disabled={busy}>
          {busy ? "Menganalisis…" : "Buat laporan"}
        </button>
      </form>
      {error && <p style={{ color: "#c0392b", marginTop: 12 }}>{error}</p>}
      {report && (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 12, opacity: 0.6 }}>{meta}</p>
          <div
            style={{
              whiteSpace: "pre-wrap",
              lineHeight: 1.6,
              fontSize: 14,
              borderTop: "1px solid var(--theme-elevation-150)",
              paddingTop: 12,
            }}
          >
            {report}
          </div>
        </div>
      )}
    </section>
  );
}

export function AIStudioClient() {
  return (
    <>
      <BlogDraftPanel />
      <MarketIntelPanel />
    </>
  );
}
