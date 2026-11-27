/**
 * /api/account/forgot — kirim email reset password pelanggan.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Token dibuat lewat Payload (`forgotPassword` dengan disableEmail) lalu email
 * dikirim sendiri memakai key Resend hasil resolveIntegrations() — jadi tetap
 * jalan walau key Resend hanya diisi di CMS. Reset-nya sendiri memakai
 * endpoint bawaan Payload: POST /api/customers/reset-password {token,password}.
 *
 * Balasan SELALU sama (ok) — terdaftar atau tidak — agar endpoint tidak bisa
 * dipakai mengecek email mana yang punya akun.
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";
import { resolveIntegrations } from "@/lib/integrations";
import { sendEmail } from "@/lib/email";
import { clientKey, rateLimit } from "@/lib/ai/rateLimit";
import { defaultLocale, isLocale } from "@/lib/i18n";
import { resetPasswordHtml, resetPasswordSubject } from "@/lib/accountEmail";

export async function POST(request: Request) {
  const rl = await rateLimit(clientKey(request, "account-forgot"), 5);
  if (!rl.allowed)
    return NextResponse.json({ error: "rate-limited" }, { status: 429 });

  let body: { email?: string; locale?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const email = body.email?.trim().toLowerCase();
  const locale = isLocale(body.locale) ? body.locale : defaultLocale;
  if (!email) return NextResponse.json({ error: "missing" }, { status: 400 });

  try {
    const payload = await getPayloadClient();
    const token = await payload.forgotPassword({
      collection: "customers",
      data: { email },
      disableEmail: true,
    });
    if (token) {
      const integrations = await resolveIntegrations();
      await sendEmail({
        apiKey: integrations.resendApiKey,
        from: integrations.emailFrom,
        replyTo: integrations.emailReplyTo,
        to: email,
        subject: resetPasswordSubject(locale),
        html: resetPasswordHtml(token, locale),
      });
    }
  } catch (err) {
    // Email tidak terdaftar / gagal kirim — tetap jawab sama.
    console.error("Forgot password:", err);
  }

  return NextResponse.json({ ok: true });
}
