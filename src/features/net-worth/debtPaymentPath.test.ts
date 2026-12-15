import { describe, expect, it } from "vitest";
import { debtPaymentPath } from "./debtPaymentPath";
import { netWorthEditPath } from "./netWorthEditPath";

describe("debtPaymentPath", () => {
  it("points a debt to its payment screen", () => {
    expect(debtPaymentPath("k17abc")).toBe("/net-worth/debts/k17abc/pay");
  });

  it("puts the payment screen next to the debt's edit screen", () => {
    expect(debtPaymentPath("k17abc").replace(/\/pay$/, "/edit")).toBe(
      netWorthEditPath("debt", "k17abc"),
    );
  });
});
