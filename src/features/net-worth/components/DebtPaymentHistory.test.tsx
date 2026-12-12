// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import DebtPaymentHistory, { DELETED_ACCOUNT_LABEL, type DebtPayment } from "./DebtPaymentHistory";

// US3.4: «Pagaments» on the debt's edit screen.

afterEach(cleanup);

const NOW = new Date(2026, 11, 7, 12).getTime();

function payment(id: string, overrides: Partial<DebtPayment> = {}): DebtPayment {
  return {
    _id: id as Id<"debtPayments">,
    date: NOW,
    amountCents: 60000,
    accountId: "bank" as Id<"assets">,
    accountName: "Compte corrent",
    ...overrides,
  };
}

describe("DebtPaymentHistory", () => {
  it("shows each payment with its account, day and amount, in the given order", () => {
    render(
      <DebtPaymentHistory
        nowMs={NOW}
        payments={[
          payment("p1"),
          payment("p2", {
            accountName: "Efectiu",
            amountCents: 5000,
            date: new Date(2026, 11, 6, 9).getTime(),
          }),
        ]}
      />,
    );

    const rows = within(screen.getByRole("region", { name: "Pagaments" })).getAllByRole(
      "listitem",
    );
    expect(rows.map((row) => row.textContent)).toEqual([
      `PagamentCompte corrent · Avui−${formatMoney(60000)}`,
      `PagamentEfectiu · Ahir−${formatMoney(5000)}`,
    ]);
  });

  it("says the account was deleted when it no longer exists", () => {
    render(<DebtPaymentHistory nowMs={NOW} payments={[payment("p1", { accountName: null })]} />);

    expect(screen.getByText(`${DELETED_ACCOUNT_LABEL} · Avui`)).toBeTruthy();
  });

  it("shows nothing before the first payment", () => {
    const { container } = render(<DebtPaymentHistory nowMs={NOW} payments={[]} />);

    expect(container.textContent).toBe("");
  });
});
