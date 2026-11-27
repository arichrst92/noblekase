/**
 * lexical.ts — konversi teks ↔ Lexical JSON untuk fitur AI (Sprint 6).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Fungsi murni (tanpa DB/React) — bisa diuji langsung.
 *
 *   markdownToLexical  — draf AI (markdown sederhana) → isi richText Payload.
 *                        Mendukung: ## / ### heading, paragraf, daftar "- " / "1.",
 *                        dan **tebal**. Sisa markdown diperlakukan teks biasa.
 *   collectLexicalText — kumpulkan semua teks (untuk diterjemahkan).
 *   replaceLexicalText — pasang kembali teks hasil terjemahan, urutan sama,
 *                        struktur (heading, list, link, format) tidak berubah.
 */

type Node = Record<string, unknown> & { children?: Node[] };

const base = { format: "", indent: 0, version: 1, direction: "ltr" as const };

function textNodes(line: string): Node[] {
  // Pecah **tebal** menjadi node dengan format=1 (bold).
  const out: Node[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const push = (text: string, format: number) => {
    if (!text) return;
    out.push({
      type: "text",
      text,
      format,
      detail: 0,
      mode: "normal",
      style: "",
      version: 1,
    });
  };
  while ((m = re.exec(line))) {
    push(line.slice(last, m.index), 0);
    push(m[1], 1);
    last = m.index + m[0].length;
  }
  push(line.slice(last), 0);
  return out;
}

const paragraph = (line: string): Node => ({
  type: "paragraph",
  ...base,
  textFormat: 0,
  children: textNodes(line),
});

export function markdownToLexical(md: string): { root: Node } {
  const children: Node[] = [];
  let list: Node | null = null;

  const closeList = () => {
    if (list) children.push(list);
    list = null;
  };

  for (const raw of md.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      closeList();
      continue;
    }
    const heading = /^(#{2,4})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = Math.min(heading[1].length, 4);
      children.push({
        type: "heading",
        tag: `h${level}`,
        ...base,
        children: textNodes(heading[2].replace(/\*\*/g, "")),
      });
      continue;
    }
    if (/^#\s+/.test(line)) {
      // H1 dipakai judul halaman — turunkan jadi H2.
      closeList();
      children.push({
        type: "heading",
        tag: "h2",
        ...base,
        children: textNodes(line.replace(/^#\s+/, "")),
      });
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const ordered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || ordered) {
      const listType = bullet ? "bullet" : "number";
      const current = list as Node | null;
      if (!current || current.listType !== listType) {
        closeList();
        list = {
          type: "list",
          listType,
          tag: bullet ? "ul" : "ol",
          start: 1,
          ...base,
          children: [],
        };
      }
      const l = list as unknown as Node;
      l.children!.push({
        type: "listitem",
        value: l.children!.length + 1,
        ...base,
        children: textNodes((bullet ?? ordered)![1]),
      });
      continue;
    }
    closeList();
    children.push(paragraph(line));
  }
  closeList();

  if (children.length === 0) children.push(paragraph(""));
  return { root: { type: "root", ...base, children } };
}

/** Kumpulkan teks dari semua node "text" (urutan kedalaman-dulu). */
export function collectLexicalText(json: unknown): string[] {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const node = n as Node;
    if (node.type === "text" && typeof node.text === "string") {
      out.push(node.text);
    }
    if (Array.isArray(node.children)) node.children.forEach(walk);
  };
  walk((json as { root?: unknown })?.root);
  return out;
}

/**
 * Salin json lalu ganti teks node "text" berurutan dengan `texts`. Bila
 * jumlahnya tidak sama, kembalikan null (jangan simpan hasil yang tergeser).
 */
export function replaceLexicalText<T>(json: T, texts: string[]): T | null {
  if (collectLexicalText(json).length !== texts.length) return null;
  const copy = JSON.parse(JSON.stringify(json)) as T;
  let i = 0;
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const node = n as Node;
    if (node.type === "text" && typeof node.text === "string") {
      node.text = texts[i++];
    }
    if (Array.isArray(node.children)) node.children.forEach(walk);
  };
  walk((copy as { root?: unknown })?.root);
  return copy;
}
