// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import NetWorthList from "./NetWorthList";

// US3.4: what a pending debt shows in «Actius i deutes» on the home screen.

afterEach(cleanup);

/** Normalises the non-breaking spaces that `Intl` puts in currency amounts. */
function text(element: HTMLElement): string {
  return (element.textContent ?? "").replace(/\s/g, " ");
}

function debt(concept: string, amountCents: number, paidCents: number) {
  return {
    _id: `debt-${concept}` as Id<"debts">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    concept,
    amountCents,
    dueDate: new Date(2027, 0, 1).getTime(),
    paidCents,
  } satisfies Doc<"debts"> & { paidCents: number };
}

function renderList(debts: ReturnType<typeof debt>[]) {
  return render(
    <MemoryRouter>
      <NetWorthList assets={[]} debts={debts} />
    </MemoryRouter>,
  );
}

describe("NetWorthList · debts with payments", () => {
  it("shows what is pending and how much has been paid (AC1)", () => {
    // A 1.000 € debt after paying 300 € from the bank account.
    const { container } = renderList([debt("Préstec cotxe", 70000, 30000)]);

    expect(text(container)).toContain("Pendent: 700,00 €");
    const bar = screen.getByRole("progressbar", { name: "Pagat de Préstec cotxe" });
    expect(bar.getAttribute("aria-valuenow")).toBe("30");
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("30%");
    expect(screen.getByText("30 % pagat")).toBeTruthy();
  });

  it("shows an empty bar for a debt without payments", () => {
    renderList([debt("Targeta", 50000, 0)]);

    const bar = screen.getByRole("progressbar", { name: "Pagat de Targeta" });
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("0%");
    expect(screen.getByText("0 % pagat")).toBeTruthy();
  });

  it("opens the debt's edit screen, where payments are registered", () => {
    renderList([debt("Préstec cotxe", 70000, 30000)]);

    const link = screen.getByRole("link", { name: /Préstec cotxe/ });
    expect(link.getAttribute("href")).toBe("/net-worth/debts/debt-Préstec cotxe/edit");
  });
});
