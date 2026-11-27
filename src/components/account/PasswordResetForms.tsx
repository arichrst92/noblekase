/**
 * PasswordResetForms — lupa password & atur password baru (pelanggan).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 *   ForgotPasswordForm → POST /api/account/forgot (kirim email tautan reset)
 *   ResetPasswordForm  → POST /api/customers/reset-password (bawaan Payload;
 *                        sukses = langsung login, cookie sesi terpasang)
 */

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { defaultLocale, localePath, translator, type Locale } from "@/lib/i18n";

const field =
  "w-full border border-border-mid rounded-md px-3 py-2 text-sm bg-bg-base focus:border-ink-primary focus:outline-none";
const labelCls = "block text-xs text-ink-secondary mb-1";
const btn =
  "w-full bg-accent text-white px-6 py-3 rounded-md text-sm font-medium hover:bg-ink-primary transition-colors disabled:opacity-60";

export function ForgotPasswordForm({
  locale = defaultLocale,
}: {
  locale?: Locale;
}) {
  const tr = translator(locale);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await fetch("/api/account/forgot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, locale }),
    }).catch(() => {});
    // Selalu tampilkan pesan yang sama — jangan bocorkan apakah email terdaftar.
    setSent(true);
    setBusy(false);
  }

  if (sent) {
    return (
      <div className="max-w-sm">
        <p className="text-ink-secondary mb-4">{tr("account.forgotSent")}</p>
        <Link
          href={localePath(locale, "/akun/masuk")}
          className="text-sm font-medium text-accent hover:text-ink-primary"
        >
          {tr("account.login")} →
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-sm space-y-4">
      <p className="text-sm text-ink-secondary">{tr("account.forgotHint")}</p>
      <div>
        <label className={labelCls}>{tr("account.email")}</label>
        <input
          type="email"
          className={field}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <button type="submit" disabled={busy} className={btn}>
        {busy ? tr("account.processing") : tr("account.forgotCta")}
      </button>
    </form>
  );
}

export function ResetPasswordForm({
  locale = defaultLocale,
}: {
  locale?: Locale;
}) {
  const tr = translator(locale);
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <div className="max-w-sm">
        <p className="text-ink-secondary mb-4">{tr("account.resetNoToken")}</p>
        <Link
          href={localePath(locale, "/akun/lupa")}
          className="text-sm font-medium text-accent hover:text-ink-primary"
        >
          {tr("account.forgotCta")} →
        </Link>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError(tr("account.passwordHint"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/customers/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (!res.ok) {
        setError(tr("account.resetFail"));
        setBusy(false);
        return;
      }
      router.push(localePath(locale, "/akun"));
      router.refresh();
    } catch {
      setError(tr("account.resetFail"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-sm space-y-4">
      <div>
        <label className={labelCls}>{tr("account.newPassword")}</label>
        <input
          type="password"
          className={field}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />
        <p className="text-[11px] text-ink-tertiary mt-1">
          {tr("account.passwordHint")}
        </p>
      </div>
      {error && <p className="text-sm text-accent">{error}</p>}
      <button type="submit" disabled={busy} className={btn}>
        {busy ? tr("account.processing") : tr("account.resetCta")}
      </button>
    </form>
  );
}
