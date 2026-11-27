import { describe, expect, it } from "vitest";
import { localePath, stripLocale } from "@/lib/i18n";
import { MAX_QTY_PER_ITEM, INVOICE_DURATION_SECONDS } from "@/lib/commerce";

describe("i18n path", () => {
  it("ID tanpa prefix, EN dengan /en", () => {
    expect(localePath("id", "/produk")).toBe("/produk");
    expect(localePath("en", "/produk")).toBe("/en/produk");
    expect(stripLocale("/en/produk").locale).toBe("en");
    expect(stripLocale("/produk").locale).toBe("id");
  });
});

describe("aturan toko", () => {
  it("batas yang disepakati", () => {
    expect(MAX_QTY_PER_ITEM).toBe(10);
    expect(INVOICE_DURATION_SECONDS).toBe(7200);
  });
});
