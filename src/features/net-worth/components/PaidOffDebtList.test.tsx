// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import PaidOffDebtList, { type PaidOffDebt } from "./PaidOffDebtList";

// US3.4 AC4: «Deutes liquidats» on the home screen.

afterEach(cleanup);

/** Normalises the non-breaking spaces that `Intl` puts in currency amounts. */
function text(element: HTMLElement): string {
  return (element.textContent ?? "").replace(/\s/g, " ");
}

function paidOff(concept: string, paidOffAt: Date, paidCents: number): PaidOffDebt {
  return {
    _id: `debt-${concept}` as Id<"debts">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    concept,
    amountCents: 0,
    dueDate: new Date(2027, 0, 1).getTime(),
    paidOffAt: paidOffAt.getTime(),
    paidCents,
  };
}

function renderList(debts: PaidOffDebt[]) {
  return render(
    <MemoryRouter>
      <PaidOffDebtList debts={debts} />
    </MemoryRouter>,
  );
}

describe("PaidOffDebtList", () => {
  it("shows each paid-off debt with «Liquidat el {data}» and the total paid", () => {
    renderList([paidOff("Préstec cotxe", new Date(2026, 11, 11), 100000)]);

    const row = screen.getByRole("link", { name: /Préstec cotxe/ });
    expect(text(row)).toContain("Liquidat el 11 de des. del 2026");
    expect(text(row)).toContain("Pagat 1.000,00 €");
  });

  it("does not show «Pagat» for a debt paid off by editing it to 0", () => {
    renderList([paidOff("Deute perdonat", new Date(2026, 11, 1), 0)]);

    const row = screen.getByRole("link", { name: /Deute perdonat/ });
    expect(within(row).queryByText(/Pagat/)).toBeNull();
  });

  it("keeps the order it receives (most recently paid off first) and opens each debt", () => {
    renderList([
      paidOff("Recent", new Date(2026, 11, 10), 5000),
      paidOff("Antic", new Date(2026, 10, 1), 5000),
    ]);

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/net-worth/debts/debt-Recent/edit",
      "/net-worth/debts/debt-Antic/edit",
    ]);
  });
});
