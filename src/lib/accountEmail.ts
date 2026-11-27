/**
 * accountEmail.ts — template email akun pelanggan (reset password).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Dipakai oleh /api/account/forgot (jalur utama, pakai key Resend dari CMS)
 * dan oleh config forgotPassword collection `customers` (bila endpoint bawaan
 * Payload /api/customers/forgot-password dipanggil langsung) — supaya tautan
 * selalu menuju halaman frontend /akun/reset, bukan panel admin.
 */

import { localePath, type Locale } from "@/lib/i18n";

const SITE = () =>
  (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );

export function resetPasswordUrl(token: string, locale: Locale): string {
  return `${SITE()}${localePath(locale, "/akun/reset")}?token=${encodeURIComponent(token)}`;
}

export function resetPasswordSubject(locale: Locale): string {
  return locale === "en"
    ? "Reset your Noblekase password"
    : "Atur ulang password Noblekase";
}

export function resetPasswordHtml(token: string, locale: Locale): string {
  const url = resetPasswordUrl(token, locale);
  const copy =
    locale === "en"
      ? {
          h: "Reset your password",
          p: "We received a request to reset the password for your Noblekase account. The link below is valid for 1 hour.",
          cta: "Set a new password",
          ignore:
            "If you didn't request this, you can ignore this email — your password won't change.",
        }
      : {
          h: "Atur ulang password",
          p: "Kami menerima permintaan untuk mengatur ulang password akun Noblekase kamu. Tautan di bawah berlaku 1 jam.",
          cta: "Buat password baru",
          ignore:
            "Kalau kamu tidak memintanya, abaikan email ini — password kamu tidak berubah.",
        };
  return `
    <div style="font-family:system-ui,sans-serif;max-width:480px">
      <h2>${copy.h}</h2>
      <p>${copy.p}</p>
      <p><a href="${url}" style="display:inline-block;background:#F15A24;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${copy.cta}</a></p>
      <p style="color:#888;font-size:12px">${copy.ignore}</p>
      <p style="color:#888;font-size:12px">Noblekase · PT Solusi Inovasi Bangsa</p>
    </div>`;
}
