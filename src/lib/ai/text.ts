/**
 * text.ts — utilitas teks kecil untuk fitur AI (fungsi murni, mudah diuji).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 */

/** Judul → slug URL (huruf kecil, tanpa aksen, dipisah "-", maks 80). */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Pecah daftar teks menjadi beberapa batch agar satu permintaan terjemahan
 * tidak melebihi batas karakter (dan batas token model).
 */
export function chunkTexts(texts: string[], maxChars = 6000): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let size = 0;
  for (const t of texts) {
    if (cur.length && size + t.length > maxChars) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(t);
    size += t.length;
  }
  if (cur.length) out.push(cur);
  return out;
}
