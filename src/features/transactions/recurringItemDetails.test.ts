import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { RecurringPayment } from "./groupRecurringByStatus";
import { recurringItemDetails } from "./recurringItemDetails";

function payment(overrides: Partial<RecurringPayment> = {}): RecurringPayment {
  return {
    _id: "rule1" as Id<"recurringTransactions">,
    sourceTransactionId: "tx1" as Id<"transactions">,
    type: "expense",
    amountCents: 1299,
    category: "subscriptions",
    concept: "Netflix",
    frequency: "monthly",
    dayOfMonth: 24,
    monthOfYear: 11,
    status: "active",
    ...overrides,
  };
}

describe("recurringItemDetails", () => {
  it("shows the category and when an active payment is charged", () => {
    expect(recurringItemDetails(payment())).toBe("Subscripcions · Mensual, dia 24");
  });

  it("adds «Pausat» to a paused payment", () => {
    expect(recurringItemDetails(payment({ status: "paused" }))).toBe(
      "Subscripcions · Mensual, dia 24 · Pausat",
    );
  });

  it("shows only «Finalitzat» for a finished payment", () => {
    expect(recurringItemDetails(payment({ status: "finished" }))).toBe(
      "Subscripcions · Finalitzat",
    );
  });

  it("shows the account between the category and the frequency (US3.5)", () => {
    expect(recurringItemDetails(payment(), "Compte corrent")).toBe(
      "Subscripcions · Compte corrent · Mensual, dia 24",
    );
  });

  it("also shows the account of a paused or finished payment", () => {
    expect(recurringItemDetails(payment({ status: "paused" }), "Efectiu")).toBe(
      "Subscripcions · Efectiu · Mensual, dia 24 · Pausat",
    );
    expect(recurringItemDetails(payment({ status: "finished" }), "Efectiu (tancat)")).toBe(
      "Subscripcions · Efectiu (tancat) · Finalitzat",
    );
  });

  it("shows the day and month of a yearly payment", () => {
    expect(
      recurringItemDetails(
        payment({ category: "transport", frequency: "yearly", dayOfMonth: 15, monthOfYear: 3 }),
      ),
    ).toBe("Transport · Anual, 15 de març");
  });
});
