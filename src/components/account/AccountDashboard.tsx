/**
 * AccountDashboard — ringkasan akun + riwayat pesanan (Sprint 9).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Mengambil data dari /api/account/orders (yang mengautentikasi pelanggan dari
 * cookie). Bila belum login, menampilkan ajakan masuk.
 */

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/format";
import {
  defaultLocale,
  localePath,
  t,
  translator,
  type Locale,
  type TranslationKey,
} from "@/lib/i18n";

interface AccountOrder {
  orderNumber: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  total: number;
  courierName: string;
  waybillId: string;
  createdAt: string;
  items: { name: string; quantity: number; lineTotal: number }[];
}

export function AccountDashboard({
  locale = defaultLocale,
}: {
  locale?: Locale;
}) {
  const tr = translator(locale);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [name, setName] = useState("");
  const [orders, setOrders] = useState<AccountOrder[]>([]);

  const [claimNumber, setClaimNumber] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMsg, setClaimMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  async function loadOrders() {
    try {
      const res = await fetch("/api/account/orders");
      if (res.status === 401) {
        setAuthed(false);
      } else {
        const data = await res.json();
        setAuthed(true);
        setName(data.name ?? "");
        setOrders(Array.isArray(data.orders) ? data.orders : []);
      }
    } catch {
      setAuthed(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOrders();
  }, []);

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    if (!claimNumber.trim()) return;
    setClaimBusy(true);
    setClaimMsg(null);
    try {
      const res = await fetch("/api/account/orders/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber: claimNumber }),
      });
      if (res.ok) {
        setClaimMsg({ ok: true, text: tr("account.claimOk") });
        setClaimNumber("");
        await loadOrders();
      } else {
        setClaimMsg({ ok: false, text: tr("account.claimFail") });
      }
    } catch {
      setClaimMsg({ ok: false, text: tr("account.claimFail") });
    } finally {
      setClaimBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/customers/logout", { method: "POST" }).catch(() => {});
    router.refresh();
    router.push(localePath(locale, "/akun/masuk"));
  }

  if (loading)
    return <p className="text-ink-tertiary">{t(locale, "track.loading")}</p>;

  if (!authed) {
    return (
      <div>
        <p className="text-ink-secondary mb-4">{tr("account.mustLogin")}</p>
        <Link
          href={localePath(locale, "/akun/masuk")}
          className="inline-block bg-accent text-white px-6 py-3 rounded-md text-sm font-medium hover:bg-ink-primary transition-colors"
        >
          {tr("account.login")}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <p className="text-lg">{tr("account.greeting", { name })}</p>
        <button
          type="button"
          onClick={logout}
          className="text-sm text-ink-secondary hover:text-accent"
        >
          {tr("account.logout")}
        </button>
      </div>

      <h2 className="font-serif text-xl font-medium mb-4">
        {tr("account.ordersHeading")}
      </h2>
      {orders.length === 0 ? (
        <p className="text-ink-secondary">{tr("account.noOrders")}</p>
      ) : (
        <ul className="space-y-4">
          {orders.map((o) => (
            <li
              key={o.orderNumber}
              className="border border-border-light rounded-lg p-4 bg-bg-cream"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium">{o.orderNumber}</span>
                <span className="font-serif">{formatRupiah(o.total)}</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary mb-2">
                <span>
                  {t(locale, `track.pay.${o.paymentStatus}` as TranslationKey)}
                </span>
                <span>·</span>
                <span>
                  {t(
                    locale,
                    `track.ful.${o.fulfillmentStatus}` as TranslationKey,
                  )}
                </span>
                {o.courierName && (
                  <>
                    <span>·</span>
                    <span>{o.courierName}</span>
                  </>
                )}
                {o.waybillId && (
                  <>
                    <span>·</span>
                    <span className="font-mono">{o.waybillId}</span>
                  </>
                )}
              </div>
              <ul className="text-sm text-ink-secondary">
                {o.items.map((i, idx) => (
                  <li key={idx}>
                    {i.name} × {i.quantity}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {/* Tautkan order tamu lama — riwayat hanya memuat order tertaut. */}
      <div className="mt-10 pt-8 border-t border-border-light">
        <h3 className="font-medium mb-1">{tr("account.claimHeading")}</h3>
        <p className="text-sm text-ink-secondary mb-3">
          {tr("account.claimHint")}
        </p>
        <form onSubmit={claim} className="flex gap-2">
          <input
            type="text"
            value={claimNumber}
            onChange={(e) => setClaimNumber(e.target.value)}
            placeholder={tr("account.claimPlaceholder")}
            className="flex-1 border border-border-light rounded-md px-3 py-2 text-sm bg-white font-mono"
          />
          <button
            type="submit"
            disabled={claimBusy}
            className="bg-ink-primary text-bg-base px-4 py-2 rounded-md text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
          >
            {claimBusy ? tr("account.processing") : tr("account.claimCta")}
          </button>
        </form>
        {claimMsg && (
          <p
            className={`text-sm mt-2 ${claimMsg.ok ? "text-accent" : "text-red-600"}`}
          >
            {claimMsg.text}
          </p>
        )}
      </div>
    </div>
  );
}
