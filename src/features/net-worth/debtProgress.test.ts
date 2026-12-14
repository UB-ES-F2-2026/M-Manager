import { describe, expect, it } from "vitest";
import { debtBarPercent, debtPaidPercent, debtTotalCents, sumPaidCents } from "./debtProgress";

describe("debtTotalCents", () => {
  it("is what has been paid plus what is still pending", () => {
    // AC1: a 1.000 € debt after paying 300 €.
    expect(debtTotalCents({ amountCents: 70000, paidCents: 30000 })).toBe(100000);
  });
});

describe("debtPaidPercent", () => {
  it("is the whole percentage already paid (AC1: 300 of 1.000 € → 30)", () => {
    expect(debtPaidPercent({ amountCents: 70000, paidCents: 30000 })).toBe(30);
  });

  it("is 0 when nothing has been paid yet", () => {
    expect(debtPaidPercent({ amountCents: 100000, paidCents: 0 })).toBe(0);
  });

  it("rounds down, so it only reaches 100 once nothing is pending", () => {
    expect(debtPaidPercent({ amountCents: 1, paidCents: 99999 })).toBe(99);
    expect(debtPaidPercent({ amountCents: 0, paidCents: 100000 })).toBe(100);
  });

  it("is 0 for a debt with no amount at all", () => {
    // A debt paid off by editing its amount to 0, without any payment.
    expect(debtPaidPercent({ amountCents: 0, paidCents: 0 })).toBe(0);
  });
});

describe("debtBarPercent", () => {
  it("is the percentage paid while something is pending", () => {
    expect(debtBarPercent({ amountCents: 70000, paidCents: 30000 })).toBe(30);
  });

  it("is 100 for a paid-off debt, also one paid off without payments", () => {
    expect(debtBarPercent({ amountCents: 0, paidCents: 100000, paidOffAt: 1 })).toBe(100);
    expect(debtBarPercent({ amountCents: 0, paidCents: 0, paidOffAt: 1 })).toBe(100);
  });
});

describe("sumPaidCents", () => {
  it("adds up the debt's payments", () => {
    expect(sumPaidCents([{ amountCents: 20000 }, { amountCents: 10000 }])).toBe(30000);
  });

  it("is 0 before the first payment", () => {
    expect(sumPaidCents([])).toBe(0);
  });
});
