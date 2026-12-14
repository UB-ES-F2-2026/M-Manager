import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { RecurrenceStatus } from "../../../convex/lib/recurringStatus";
import { groupRecurringByStatus, type RecurringPayment } from "./groupRecurringByStatus";

function payment(concept: string, status: RecurrenceStatus): RecurringPayment {
  return {
    _id: `rule-${concept}` as Id<"recurringTransactions">,
    sourceTransactionId: `tx-${concept}` as Id<"transactions">,
    type: "expense",
    amountCents: 1299,
    category: "subscriptions",
    concept,
    frequency: "monthly",
    dayOfMonth: 24,
    monthOfYear: 11,
    status,
  };
}

function summary(groups: ReturnType<typeof groupRecurringByStatus>) {
  return groups.map((group) => ({
    title: group.title,
    concepts: group.payments.map((item) => item.concept),
  }));
}

describe("groupRecurringByStatus", () => {
  it("groups the payments into active, paused and finished, in that order", () => {
    const groups = groupRecurringByStatus([
      payment("Gimnàs", "paused"),
      payment("Lloguer", "active"),
      payment("Spotify", "finished"),
      payment("Netflix", "active"),
    ]);

    expect(summary(groups)).toEqual([
      { title: "Actius", concepts: ["Lloguer", "Netflix"] },
      { title: "Pausats", concepts: ["Gimnàs"] },
      { title: "Finalitzats", concepts: ["Spotify"] },
    ]);
  });

  it("keeps the order of the list inside each group", () => {
    const groups = groupRecurringByStatus([
      payment("aigua", "active"),
      payment("Àpats", "active"),
      payment("Gimnàs", "active"),
    ]);

    expect(groups[0].payments.map((item) => item.concept)).toEqual(["aigua", "Àpats", "Gimnàs"]);
  });

  it("leaves out the groups without payments", () => {
    const groups = groupRecurringByStatus([payment("Netflix", "finished")]);

    expect(summary(groups)).toEqual([{ title: "Finalitzats", concepts: ["Netflix"] }]);
  });

  it("returns no groups when there are no payments", () => {
    expect(groupRecurringByStatus([])).toEqual([]);
  });
});
