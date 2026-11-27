import { describe, expect, it } from "vitest";
import {
  collectLexicalText,
  markdownToLexical,
  replaceLexicalText,
} from "@/lib/ai/lexical";

describe("markdownToLexical", () => {
  const doc = markdownToLexical(
    "Pembuka **penting** di sini.\n\n## Subjudul\n- satu\n- dua\n\n1. a\n2. b",
  );
  const kids = doc.root.children as any[];

  it("membentuk paragraf, heading, dan dua jenis list", () => {
    expect(kids.map((n) => n.type)).toEqual(["paragraph", "heading", "list", "list"]);
    expect(kids[1].tag).toBe("h2");
    expect(kids[2].listType).toBe("bullet");
    expect(kids[3].listType).toBe("number");
    expect(kids[2].children).toHaveLength(2);
  });

  it("mengubah **tebal** jadi node bold (format 1)", () => {
    const bold = kids[0].children.find((c: any) => c.text === "penting");
    expect(bold.format).toBe(1);
  });

  it("dokumen kosong tetap valid (satu paragraf)", () => {
    expect(markdownToLexical("").root.children).toHaveLength(1);
  });
});

describe("collect/replaceLexicalText", () => {
  it("mengganti teks tanpa mengubah struktur", () => {
    const doc = markdownToLexical("## Judul\nHalo dunia");
    const texts = collectLexicalText(doc);
    expect(texts).toEqual(["Judul", "Halo dunia"]);
    const out = replaceLexicalText(doc, ["Title", "Hello world"])!;
    expect(collectLexicalText(out)).toEqual(["Title", "Hello world"]);
    expect((out.root.children as any[])[0].tag).toBe("h2");
    // sumber tidak ikut berubah
    expect(collectLexicalText(doc)).toEqual(["Judul", "Halo dunia"]);
  });

  it("menolak jumlah terjemahan yang tidak cocok", () => {
    const doc = markdownToLexical("a\n\nb");
    expect(replaceLexicalText(doc, ["x"])).toBeNull();
  });
});
