import { describe, expect, it } from "vitest";
import { allocateOldestFirst, chargeFigures, chargeStatus, fmtMoney, fromCents, isPaymentMethod, parseMoney, receiptNumber, toCents } from "@/src/modules/finance/rules";

describe("money", () => {
  it("parses typed amounts into cents", () => {
    expect(parseMoney("12")).toBe(1200);
    expect(parseMoney(" 1,234.5 ")).toBe(123450);
    expect(parseMoney("0.07")).toBe(7);
    expect(parseMoney("")).toBeNull();
  });
  it("refuses bad, zero and negative amounts", () => {
    expect(parseMoney("1.234")).toHaveProperty("error");
    expect(parseMoney("-5")).toHaveProperty("error");
    expect(parseMoney("abc")).toHaveProperty("error");
    expect(parseMoney("0")).toHaveProperty("error");
    expect(parseMoney("0", { allowZero: true })).toBe(0);
    expect(parseMoney("999999999999")).toHaveProperty("error");
  });
  it("converts database numerics without float drift", () => {
    expect(toCents("1234.50")).toBe(123450);
    expect(toCents("0.1")).toBe(10);
    expect(toCents("-3.05")).toBe(-305);
    expect(toCents(null)).toBe(0);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(fromCents(123450)).toBe("1234.50");
    expect(fromCents(5)).toBe("0.05");
    expect(fromCents(-305)).toBe("-3.05");
  });
  it("formats for people", () => {
    expect(fmtMoney(123456789, "USD")).toBe("USD 1,234,567.89");
    expect(fmtMoney(0, "USD")).toBe("USD 0.00");
  });
  it("knows the payment methods", () => {
    expect(isPaymentMethod("CASH")).toBe(true);
    expect(isPaymentMethod("BITCOIN")).toBe(false);
  });
});

describe("charges", () => {
  it("nets discount and waivers off the amount", () => {
    expect(chargeFigures({ amount: 10000, discount: 1000, waived: 2000, paid: 3000 })).toEqual({ net: 7000, balance: 4000 });
    expect(chargeFigures({ amount: 1000, discount: 0, waived: 0, paid: 1500 }).balance).toBe(0);
  });
  it("derives the status", () => {
    expect(chargeStatus({ amount: 1000, discount: 0, waived: 0, paid: 0 })).toBe("OPEN");
    expect(chargeStatus({ amount: 1000, discount: 0, waived: 0, paid: 400 })).toBe("PARTIAL");
    expect(chargeStatus({ amount: 1000, discount: 200, waived: 0, paid: 800 })).toBe("PAID");
    expect(chargeStatus({ amount: 1000, discount: 0, waived: 1000, paid: 0 })).toBe("WAIVED");
    expect(chargeStatus({ amount: 1000, discount: 0, waived: 0, paid: 0, cancelled: true })).toBe("CANCELLED");
  });
});

describe("allocation", () => {
  const charges = [
    { id: "late", balance: 500, dueDate: null, createdAt: new Date("2026-01-01T00:00:00Z") },
    { id: "feb", balance: 300, dueDate: "2026-02-01", createdAt: new Date("2026-01-05T00:00:00Z") },
    { id: "jan-b", balance: 200, dueDate: "2026-01-15", createdAt: new Date("2026-01-03T00:00:00Z") },
    { id: "jan-a", balance: 100, dueDate: "2026-01-15", createdAt: new Date("2025-12-30T00:00:00Z") },
    { id: "paid", balance: 0, dueDate: "2025-01-01", createdAt: new Date("2025-01-01T00:00:00Z") },
  ];
  it("pays the oldest due date first, then the oldest charge, undated last", () => {
    const r = allocateOldestFirst(charges, 450);
    expect(r.allocations).toEqual([
      { chargeId: "jan-a", amount: 100 },
      { chargeId: "jan-b", amount: 200 },
      { chargeId: "feb", amount: 150 },
    ]);
    expect(r.left).toBe(0);
  });
  it("reports what is left over", () => {
    const r = allocateOldestFirst(charges, 1500);
    expect(r.allocations.map((a) => a.chargeId)).toEqual(["jan-a", "jan-b", "feb", "late"]);
    expect(r.left).toBe(400);
  });
});

describe("receipts", () => {
  it("numbers receipts per branch and year", () => {
    expect(receiptNumber("HA02", 2026, 17)).toBe("HA02-2026-000017");
  });
});
