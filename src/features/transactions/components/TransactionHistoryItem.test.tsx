// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { Transaction } from "../hooks/useTransactionHistory";
import TransactionHistoryItem from "./TransactionHistoryItem";

// US3.5: a history row shows the movement's account.

afterEach(cleanup);

const TRANSACTION: Transaction = {
  _id: "tx1" as Id<"transactions">,
  _creationTime: 0,
  userId: "user-1" as Id<"users">,
  type: "expense",
  amountCents: 5000,
  date: new Date(2026, 11, 12).getTime(),
  category: "groceries",
  concept: "Compra setmanal",
};

function renderItem(accountLabel?: string) {
  render(
    <MemoryRouter>
      <ul>
        <TransactionHistoryItem transaction={TRANSACTION} accountLabel={accountLabel} />
      </ul>
    </MemoryRouter>,
  );
}

describe("TransactionHistoryItem · account", () => {
  it("shows the account next to the category, also when it is closed", () => {
    renderItem("Compte antic (tancat)");

    expect(screen.getByText("Supermercat · Compte antic (tancat)")).toBeTruthy();
  });

  it("shows only the category for «Sense compte»", () => {
    renderItem();

    expect(screen.getByText("Supermercat")).toBeTruthy();
  });
});
