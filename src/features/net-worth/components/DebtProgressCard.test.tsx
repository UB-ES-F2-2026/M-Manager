// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { formatPaidOffDate } from "../debtProgress";
import DebtProgressCard, { type DebtWithPaid } from "./DebtProgressCard";

// US3.4: progress card at the top of «Editar deute».

afterEach(cleanup);

/** Normalises the non-breaking spaces that `Intl` puts in currency amounts. */
function text(element: HTMLElement): string {
  return (element.textContent ?? "").replace(/\s/g, " ");
}

function debt(overrides: Partial<DebtWithPaid> = {}): DebtWithPaid {
  return {
    _id: "debt-1" as Id<"debts">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    concept: "Préstec del cotxe",
    amountCents: 70000,
    dueDate: new Date(2027, 0, 1).getTime(),
    paidCents: 30000,
    ...overrides,
  };
}

function bar() {
  return screen.getByRole("progressbar", { name: "Pagat de Préstec del cotxe" });
}

describe("DebtProgressCard", () => {
  it("shows what is left, the percentage and what has been paid (AC1: 300 of 1.000 €)", () => {
    const { container } = render(<DebtProgressCard debt={debt()} />);

    expect(text(container)).toContain("Queden 700,00 € · 30 %");
    expect(text(container)).toContain("Pagat 300,00 € de 1.000,00 €");
    expect(bar().getAttribute("aria-valuenow")).toBe("30");
    // The percentage is already in the text, so the bar does not repeat it.
    expect(screen.queryByText(/% pagat/)).toBeNull();
  });

  it("starts at 0 % and without «Pagat» before the first payment", () => {
    const { container } = render(<DebtProgressCard debt={debt({ paidCents: 0 })} />);

    expect(text(container)).toContain("Queden 700,00 € · 0 %");
    expect(text(container)).not.toContain("Pagat");
  });

  it("shows a paid-off debt as «Liquidat el {data}», full and out of the net worth", () => {
    const paidOffAt = new Date(2026, 11, 11).getTime();
    const { container } = render(
      <DebtProgressCard debt={debt({ amountCents: 0, paidCents: 100000, paidOffAt })} />,
    );

    expect(text(container)).toContain(`Liquidat el ${formatPaidOffDate(paidOffAt)}`);
    expect(text(container)).toContain("Pagat 1.000,00 € de 1.000,00 €");
    expect(text(container)).toContain("Aquest deute ja no compta al patrimoni net.");
    expect(text(container)).not.toContain("Queden");
    expect(bar().getAttribute("aria-valuenow")).toBe("100");
  });
});
