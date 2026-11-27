/**
 * chatSanitize.ts — bersihkan riwayat chat dari browser (fungsi murni).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 */

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** Batas panjang satu pesan & jumlah riwayat yang diteruskan ke model. */
export const MAX_MESSAGE_CHARS = 1000;
export const MAX_HISTORY = 8;

/**
 * Bersihkan riwayat dari browser (revisi audit). Riwayat sepenuhnya dikirim
 * klien, jadi TIDAK boleh dipercaya:
 *   - hanya role "user" / "assistant" — pesan "system" sisipan klien bisa
 *     membajak aturan asisten (prompt injection);
 *   - tiap pesan dipotong ke MAX_MESSAGE_CHARS agar biaya token terkendali;
 *   - maksimal MAX_HISTORY pesan terakhir.
 */
export function sanitizeMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is ChatMessage =>
        !!m &&
        typeof m === "object" &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0,
    )
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, MAX_MESSAGE_CHARS),
    }))
    .slice(-MAX_HISTORY);
}
