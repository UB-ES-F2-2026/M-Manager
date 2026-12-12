// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import type { HistoryTransfer } from "../../transactions/historyEntries";
import TransferHistoryItem, { DELETED_ACCOUNT_LABEL } from "./TransferHistoryItem";

// US3.6 · AC3: a transfer in the history.

afterEach(cleanup);

function transfer(overrides: Partial<HistoryTransfer> = {}): HistoryTransfer {
  return {
    _id: "transfer-1" as Id<"transfers">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    fromAccountId: "current" as Id<"assets">,
    toAccountId: "savings" as Id<"assets">,
    amountCents: 20000,
    date: new Date(2026, 11, 11).getTime(),
    concept: "Transferència",
    fromAccountName: "Compte corrent",
    toAccountName: "Estalvi",
    ...overrides,
  };
}

function renderItem(item: HistoryTransfer) {
  render(
    <MemoryRouter>
      <ul>
        <TransferHistoryItem transfer={item} />
      </ul>
    </MemoryRouter>,
  );
}

describe("TransferHistoryItem", () => {
  it("shows «{origen} → {destí}» and the amount without sign, and opens the edit screen", () => {
    renderItem(transfer());

    const row = screen.getByRole("link", { name: /Compte corrent → Estalvi/ });
    expect(row.getAttribute("href")).toBe("/transfers/transfer-1/edit");
    expect(row.textContent).toContain(formatMoney(20000));
    expect(row.textContent).not.toMatch(/[+−-]\s?200/);
    const amount = row.lastElementChild as HTMLElement;
    expect(amount.textContent).toBe(formatMoney(20000));
    expect(amount.className).not.toMatch(/danger|success/);
  });

  it("says the account was deleted when it no longer exists", () => {
    renderItem(transfer({ toAccountName: null }));

    expect(screen.getByText(`Compte corrent → ${DELETED_ACCOUNT_LABEL}`)).toBeTruthy();
  });
});
