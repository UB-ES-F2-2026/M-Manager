// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import DebtProgressCard from "./DebtProgressCard";

// US3.4: progress card at the top of «Editar deute».

afterEach(cleanup);

/** Normalises the non-breaking spaces that `Intl` puts in currency amounts. */
function text(element: HTMLElement): string {
  return (element.textContent ?? "").replace(/\s/g, " ");
}

const DEBT: Doc<"debts"> = {
  _id: "debt-1" as Id<"debts">,
  _creationTime: 0,
  userId: "user-1" as Id<"users">,
  concept: "Préstec del cotxe",
  amountCents: 70000,
  dueDate: new Date(2027, 0, 1).getTime(),
};

describe("DebtProgressCard", () => {
  it("shows what is left and the percentage paid (AC1: 300 of 1.000 €)", () => {
    const { container } = render(
      <DebtProgressCard debt={DEBT} payments={[{ amountCents: 20000 }, { amountCents: 10000 }]} />,
    );

    expect(text(container)).toContain("Queden 700,00 € · 30 %");
    const bar = screen.getByRole("progressbar", { name: "Pagat de Préstec del cotxe" });
    expect(bar.getAttribute("aria-valuenow")).toBe("30");
    // The percentage is already in the text, so the bar does not repeat it.
    expect(screen.queryByText(/% pagat/)).toBeNull();
  });

  it("starts at 0 % before the first payment", () => {
    const { container } = render(<DebtProgressCard debt={DEBT} payments={[]} />);

    expect(text(container)).toContain("Queden 700,00 € · 0 %");
  });
});
