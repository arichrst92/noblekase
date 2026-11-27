/**
 * Reservasi stok atomik & pelepasan idempoten (lib/stock.ts) dengan pool palsu.
 */
import { describe, expect, it } from "vitest";
import { releaseStock, reserveStock } from "@/lib/stock";

/** Database mini: tabel products {id→stock} & orders {id→stock_released}. */
function fakePayload(stock: Record<number, number>, released: Record<number, boolean> = {}) {
  const query = async (q: string, v: unknown[]) => {
    if (q.startsWith("UPDATE products SET stock = stock - $1")) {
      const [qty, id] = v as [number, number];
      if ((stock[id] ?? 0) >= qty) {
        stock[id] -= qty;
        return { rowCount: 1 };
      }
      return { rowCount: 0 };
    }
    if (q.startsWith("UPDATE products SET stock = stock + $1")) {
      const [qty, id] = v as [number, number];
      stock[id] = (stock[id] ?? 0) + qty;
      return { rowCount: 1 };
    }
    if (q.startsWith("UPDATE orders SET stock_released = true")) {
      const [id] = v as [number];
      if (released[id]) return { rowCount: 0 };
      released[id] = true;
      return { rowCount: 1 };
    }
    throw new Error(`query tak dikenal: ${q}`);
  };
  return { payload: { db: { pool: { query } } } as never, stock, released };
}

describe("reserveStock", () => {
  it("mengurangi stok semua item bila cukup", async () => {
    const { payload, stock } = fakePayload({ 1: 5, 2: 3 });
    const r = await reserveStock(payload, [
      { product: 1, quantity: 2, nameSnapshot: "A" },
      { product: 2, quantity: 3, nameSnapshot: "B" },
    ]);
    expect(r.ok).toBe(true);
    expect(stock).toEqual({ 1: 3, 2: 0 });
  });

  it("rollback semua bila satu item kurang (tidak ada stok tersangkut)", async () => {
    const { payload, stock } = fakePayload({ 1: 5, 2: 1 });
    const r = await reserveStock(payload, [
      { product: 1, quantity: 2, nameSnapshot: "A" },
      { product: 2, quantity: 3, nameSnapshot: "B" },
    ]);
    expect(r).toEqual({ ok: false, insufficient: "B" });
    expect(stock).toEqual({ 1: 5, 2: 1 });
  });

  it("menerima product sebagai objek terpopulasi", async () => {
    const { payload, stock } = fakePayload({ 7: 2 });
    const r = await reserveStock(payload, [{ product: { id: 7 }, quantity: 2 }]);
    expect(r.ok).toBe(true);
    expect(stock[7]).toBe(0);
  });
});

describe("releaseStock", () => {
  it("mengembalikan stok sekali saja walau dipanggil berulang", async () => {
    const { payload, stock } = fakePayload({ 1: 0 });
    const order = { id: 10, items: [{ product: 1, quantity: 2 }] };
    expect(await releaseStock(payload, order)).toBe(true);
    expect(await releaseStock(payload, order)).toBe(false);
    expect(stock[1]).toBe(2);
  });
});
