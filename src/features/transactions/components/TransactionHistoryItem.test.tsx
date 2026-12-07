// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { Transaction } from "../hooks/useTransactionHistory";
import TransactionHistoryItem from "./TransactionHistoryItem";

// US2.6: recurring movements carry the «Recurrent» label in the history.

afterEach(cleanup);

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    _id: "transaction1" as Id<"transactions">,
    _creationTime: 0,
    userId: "user1" as Id<"users">,
    type: "expense",
    amountCents: 1299,
    date: new Date(2026, 11, 7).getTime(),
    category: "subscriptions",
    concept: "Netflix",
    ...overrides,
  };
}

function renderItem(item: Transaction) {
  render(
    <MemoryRouter>
      <ul>
        <TransactionHistoryItem transaction={item} />
      </ul>
    </MemoryRouter>,
  );
  return screen.getByRole("link", { name: /Netflix/ });
}

describe("TransactionHistoryItem", () => {
  it("adds «Recurrent» after the category of a recurring movement", () => {
    const row = renderItem(transaction({ recurringId: "rule1" as Id<"recurringTransactions"> }));

    expect(row.textContent).toContain("Subscripcions · Recurrent");
    expect(screen.getByText("Recurrent")).toBeTruthy();
  });

  it("shows only the category of a one-off movement", () => {
    const row = renderItem(transaction());

    expect(row.textContent).toContain("Subscripcions");
    expect(screen.queryByText("Recurrent")).toBeNull();
  });
});
