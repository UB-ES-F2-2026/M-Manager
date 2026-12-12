// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { RecurringPayment } from "../groupRecurringByStatus";
import RecurringListItem from "./RecurringListItem";

// US2.6: a row of «Moviments recurrents».

afterEach(cleanup);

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

function renderItem(item: RecurringPayment) {
  render(
    <MemoryRouter>
      <ul>
        <RecurringListItem payment={item} />
      </ul>
    </MemoryRouter>,
  );
}

describe("RecurringListItem", () => {
  it("opens «Editar el recurrent» from an active payment", () => {
    renderItem(payment());

    const row = screen.getByRole("link", { name: /Netflix/ });
    expect(row.getAttribute("href")).toBe("/recurring/rule1/edit");
    expect(row.textContent).toContain("−12,99");
  });

  it("opens «Editar el recurrent» from a paused payment", () => {
    renderItem(payment({ status: "paused" }));

    expect(screen.getByRole("link", { name: /Netflix/ }).getAttribute("href")).toBe(
      "/recurring/rule1/edit",
    );
  });

  it("does not let a finished payment be opened", () => {
    renderItem(payment({ status: "finished" }));

    expect(screen.getByText("Netflix")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows an income with a plus sign", () => {
    renderItem(
      payment({ type: "income", category: "salary", concept: "Nòmina", amountCents: 185000 }),
    );

    expect(screen.getByRole("link", { name: /Nòmina/ }).textContent).toContain("+1.850,00");
  });
});
