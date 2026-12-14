// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import TransactionHistoryPage from "./TransactionHistoryPage";

// US3.6 · AC3 (#226): with the «Compte» filter, the history shows the movements of
// that account and the transfers where it is the origin or the destination.
// Only Convex is replaced; `transfers.list` filters by account like the real one.

const DATE = new Date(2026, 11, 10).getTime();

const ASSETS = [
  { _id: "current", name: "Compte corrent", type: "bankAccount", amountCents: 100000 },
  { _id: "savings", name: "Estalvi", type: "bankAccount", amountCents: 50000 },
  { _id: "cash", name: "Cartera", type: "cash", amountCents: 2000 },
];

const TRANSACTIONS = [
  { _id: "t1", concept: "Compra setmanal", accountId: "current" },
  { _id: "t2", concept: "Interessos", accountId: "savings" },
  { _id: "t3", concept: "Regal sense compte" },
].map((transaction) => ({
  ...transaction,
  _creationTime: 0,
  type: "expense",
  amountCents: 1000,
  date: DATE,
  category: "groceries",
}));

const TRANSFERS = [
  { _id: "f1", concept: "Cap a l'estalvi", fromAccountId: "current", toAccountId: "savings" },
  { _id: "f2", concept: "Torna al corrent", fromAccountId: "savings", toAccountId: "current" },
  { _id: "f3", concept: "Treure efectiu", fromAccountId: "savings", toAccountId: "cash" },
].map((transfer) => ({ ...transfer, _creationTime: 0, amountCents: 1000, date: DATE }));

vi.mock("convex/react", () => ({
  useQuery: (query: FunctionReference<"query">, args?: "skip" | { accountId?: string }) => {
    if (args === "skip") {
      return undefined;
    }
    switch (getFunctionName(query)) {
      case "netWorth:list":
        return { assets: ASSETS, debts: [] };
      case "transactions:list":
        return TRANSACTIONS;
      case "transfers:list":
        return TRANSFERS.filter(
          (transfer) =>
            args?.accountId === undefined ||
            transfer.fromAccountId === args.accountId ||
            transfer.toAccountId === args.accountId,
        );
      default:
        throw new Error(`Unexpected query ${getFunctionName(query)}`);
    }
  },
}));

const CONCEPTS = [...TRANSACTIONS, ...TRANSFERS].map((entry) => entry.concept);

function shownConcepts(): string[] {
  return CONCEPTS.filter((concept) => screen.queryByText(concept) !== null);
}

function renderHistory(path = "/transactions") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <TransactionHistoryPage />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

afterEach(cleanup);

describe("TransactionHistoryPage · «Compte» filter with transfers (US3.6 AC3)", () => {
  it("shows every movement and transfer without a filter", () => {
    renderHistory();

    expect(shownConcepts()).toEqual(CONCEPTS);
  });

  it("shows the account's movements and its transfers, as origin and as destination", async () => {
    const user = renderHistory();
    const filter = screen.getByRole("combobox", { name: "Compte" });

    await user.selectOptions(filter, "Compte corrent");
    expect(shownConcepts()).toEqual(["Compra setmanal", "Cap a l'estalvi", "Torna al corrent"]);

    await user.selectOptions(filter, "Estalvi");
    expect(shownConcepts()).toEqual([
      "Interessos",
      "Cap a l'estalvi",
      "Torna al corrent",
      "Treure efectiu",
    ]);

    await user.selectOptions(filter, "Tots els comptes");
    expect(shownConcepts()).toEqual(CONCEPTS);
  });

  it("starts filtered by the account of «Veure'n els moviments»", () => {
    renderHistory("/transactions?account=cash");

    expect(shownConcepts()).toEqual(["Treure efectiu"]);
  });
});
