// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { RecurrenceStatus } from "../../../../convex/lib/recurringStatus";
import type { RecurringPayment } from "../groupRecurringByStatus";
import RecurringList from "./RecurringList";

// US2.6: «Moviments recurrents» grouped by state, or its empty state.

afterEach(cleanup);

function payment(concept: string, status: RecurrenceStatus): RecurringPayment {
  return {
    _id: `rule-${concept}` as Id<"recurringTransactions">,
    sourceTransactionId: `tx-${concept}` as Id<"transactions">,
    type: "expense",
    amountCents: 1299,
    category: "subscriptions",
    concept,
    frequency: "monthly",
    dayOfMonth: 24,
    monthOfYear: 11,
    status,
  };
}

function renderList(
  payments: RecurringPayment[],
  accountLabels: ReadonlyMap<Id<"assets">, string> = new Map(),
) {
  render(
    <MemoryRouter>
      <RecurringList payments={payments} accountLabels={accountLabels} />
    </MemoryRouter>,
  );
}

describe("RecurringList", () => {
  it("shows each payment under the section of its state", () => {
    renderList([
      payment("Lloguer", "active"),
      payment("Gimnàs", "paused"),
      payment("Spotify", "finished"),
    ]);

    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Actius",
      "Pausats",
      "Finalitzats",
    ]);
    expect(within(screen.getByRole("region", { name: "Actius" })).getByText("Lloguer")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Pausats" })).getByText("Gimnàs")).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "Finalitzats" })).getByText("Spotify"),
    ).toBeTruthy();
  });

  it("shows the account of each payment, and none for «Sense compte» (US3.5)", () => {
    const bank = "bank" as Id<"assets">;
    renderList(
      [{ ...payment("Lloguer", "active"), accountId: bank }, payment("Netflix", "active")],
      new Map([[bank, "Compte corrent"]]),
    );

    expect(screen.getByRole("link", { name: /Lloguer/ }).textContent).toContain(
      "Subscripcions · Compte corrent · Mensual, dia 24",
    );
    expect(screen.getByRole("link", { name: /Netflix/ }).textContent).toContain(
      "Subscripcions · Mensual, dia 24",
    );
  });

  it("does not show the sections without payments", () => {
    renderList([payment("Netflix", "active")]);

    expect(screen.getByRole("heading", { name: "Actius" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Pausats" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Finalitzats" })).toBeNull();
  });

  it("invites to add a movement when there are no recurring payments", () => {
    renderList([]);

    expect(screen.getByText("Encara no tens moviments recurrents.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Afegir moviment" }).getAttribute("href")).toBe(
      "/transactions/new",
    );
  });
});
