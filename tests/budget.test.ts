import { describe, expect, it, vi } from "vitest";

// budget.ts mengimpor klien Payload — tidak dibutuhkan untuk fungsi murni.
vi.mock("@/lib/payload", () => ({ getPayloadClient: vi.fn() }));

const { budgetMonth, budgetExceeded, estimateCostUsd, featureEnabled, usedThisMonth } =
  await import("@/lib/ai/budget");

describe("anggaran AI", () => {
  it("periode memakai zona WIB", () => {
    // 31 Jan 2026 20:00 UTC = 1 Feb 2026 03:00 WIB
    expect(budgetMonth(new Date("2026-01-31T20:00:00Z"))).toBe("2026-02");
  });
  it("pemakaian bulan lalu dianggap 0 (reset bulanan)", () => {
    const month = budgetMonth();
    expect(usedThisMonth({ aiBudgetUsedThisMonth: 9, aiBudgetMonth: month })).toBe(9);
    expect(usedThisMonth({ aiBudgetUsedThisMonth: 9, aiBudgetMonth: "2000-01" })).toBe(0);
    expect(
      budgetExceeded({ aiBudgetCapUsd: 5, aiBudgetUsedThisMonth: 9, aiBudgetMonth: "2000-01" }),
    ).toBe(false);
    expect(
      budgetExceeded({ aiBudgetCapUsd: 5, aiBudgetUsedThisMonth: 9, aiBudgetMonth: month }),
    ).toBe(true);
    expect(budgetExceeded({ aiBudgetCapUsd: 0, aiBudgetUsedThisMonth: 99, aiBudgetMonth: month })).toBe(false);
  });
  it("model 70B lebih mahal dari 8B", () => {
    expect(estimateCostUsd("llama-3.3-70b-versatile", 4e6, 0)).toBeCloseTo(0.59);
    expect(estimateCostUsd("llama-3.1-8b-instant", 4e6, 0)).toBeCloseTo(0.05);
  });
  it("feature flag hanya mati untuk false/0/off", () => {
    process.env.X_FLAG = "false";
    expect(featureEnabled("X_FLAG")).toBe(false);
    process.env.X_FLAG = "true";
    expect(featureEnabled("X_FLAG")).toBe(true);
    delete process.env.X_FLAG;
    expect(featureEnabled("X_FLAG")).toBe(true);
  });
});
