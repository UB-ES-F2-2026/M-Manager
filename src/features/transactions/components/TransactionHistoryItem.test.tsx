// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { Transaction } from "../hooks/useTransactionHistory";
import TransactionHistoryItem from "./TransactionHistoryItem";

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

function renderItem(item: Transaction, accountLabel?: string) {
  render(
    <MemoryRouter>
      <ul>
        <TransactionHistoryItem transaction={item} accountLabel={accountLabel} />
      </ul>
    </MemoryRouter>,
  );
  return screen.getByRole("link", { name: new RegExp(item.concept) });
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

  it("shows the account next to the category, also when it is closed (US3.5)", () => {
    const row = renderItem(
      transaction({ category: "groceries", concept: "Compra setmanal" }),
      "Compte antic (tancat)",
    );

    expect(row.textContent).toContain("Supermercat · Compte antic (tancat)");
  });

  it("shows category, account and «Recurrent» together when both apply", () => {
    const row = renderItem(
      transaction({
        recurringId: "rule1" as Id<"recurringTransactions">,
        category: "groceries",
        concept: "Compra setmanal",
      }),
      "Caixa (tancat)",
    );

    expect(row.textContent).toContain("Supermercat · Caixa (tancat) · Recurrent");
    expect(screen.getByText("Recurrent")).toBeTruthy();
  });
});