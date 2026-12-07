// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { EMPTY_HISTORY_FILTERS, type Transaction } from "../hooks/useTransactionHistory";
import HistoryFilterBar from "./HistoryFilterBar";
import TransactionHistoryItem from "./TransactionHistoryItem";

// US2.6: «Recurrent» label and «Tipus de moviment» filter of the history, rendered in a DOM.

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
  return render(
    <MemoryRouter>
      <ul>
        <TransactionHistoryItem transaction={item} />
      </ul>
    </MemoryRouter>,
  );
}

describe("TransactionHistoryItem", () => {
  it("adds «Recurrent» after the category of a recurring movement", () => {
    renderItem(transaction({ recurringId: "rule1" as Id<"recurringTransactions"> }));

    expect(screen.getByText("Recurrent")).toBeTruthy();
    expect(screen.getByText(/Subscripcions/).textContent).toBe("Subscripcions · Recurrent");
  });

  it("shows only the category of a one-off movement", () => {
    renderItem(transaction());

    expect(screen.queryByText("Recurrent")).toBeNull();
    expect(screen.getByText("Subscripcions").textContent).toBe("Subscripcions");
  });
});

describe("HistoryFilterBar · Tipus de moviment", () => {
  it("starts on «Tots» and offers the three options", () => {
    render(
      <HistoryFilterBar filters={EMPTY_HISTORY_FILTERS} onChange={vi.fn()} onClear={vi.fn()} />,
    );

    const select = screen.getByLabelText<HTMLSelectElement>("Tipus de moviment");
    expect(select.value).toBe("all");
    expect(Array.from(select.options, (option) => option.text)).toEqual([
      "Tots",
      "Només recurrents",
      "Només puntuals",
    ]);
    expect(screen.queryByText("Esborrar els filtres")).toBeNull();
  });

  it("keeps the other filters when the kind changes", () => {
    const onChange = vi.fn();
    const filters = { ...EMPTY_HISTORY_FILTERS, from: "2026-12-01", category: "leisure" as const };
    render(<HistoryFilterBar filters={filters} onChange={onChange} onClear={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Tipus de moviment"), {
      target: { value: "recurring" },
    });

    expect(onChange).toHaveBeenCalledWith({ ...filters, kind: "recurring" });
  });

  it("offers «Esborrar els filtres» when only the kind is set", () => {
    const onClear = vi.fn();
    render(
      <HistoryFilterBar
        filters={{ ...EMPTY_HISTORY_FILTERS, kind: "oneOff" }}
        onChange={vi.fn()}
        onClear={onClear}
      />,
    );

    fireEvent.click(screen.getByText("Esborrar els filtres"));
    expect(onClear).toHaveBeenCalledOnce();
  });
});
