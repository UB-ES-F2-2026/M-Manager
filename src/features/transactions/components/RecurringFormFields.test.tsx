// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { NO_ACCOUNT, type AccountOption } from "../../../lib/accountOptions";
import type { RecurringFieldErrors, RecurringFields } from "../hooks/useRecurringForm";
import RecurringFormFields from "./RecurringFormFields";

// US2.6: «Compte» on «Editar el recurrent».

afterEach(cleanup);

const BANK: AccountOption = {
  id: "bank" as Id<"assets">,
  name: "Compte corrent",
  label: "Compte corrent",
  balanceCents: 325000,
};
const CASH: AccountOption = {
  id: "cash" as Id<"assets">,
  name: "Efectiu",
  label: "Efectiu",
  balanceCents: 30000,
};

const FIELDS: RecurringFields = {
  amount: "12,99",
  category: "subscriptions",
  concept: "Netflix",
  accountId: BANK.id,
  frequency: "monthly",
  dayOfMonth: "24",
};

function renderFields(fieldErrors: RecurringFieldErrors = {}) {
  const setField = vi.fn();
  render(
    <RecurringFormFields
      fields={FIELDS}
      fieldErrors={fieldErrors}
      accounts={[BANK, CASH]}
      disabled={false}
      setField={setField}
    />,
  );
  return { setField, account: screen.getByRole<HTMLSelectElement>("combobox", { name: "Compte" }) };
}

describe("RecurringFormFields · «Compte»", () => {
  it("starts with the payment's account", () => {
    expect(renderFields().account.value).toBe(BANK.id);
  });

  it("lets the user pick another account or «Sense compte»", async () => {
    const { setField, account } = renderFields();

    await userEvent.selectOptions(account, CASH.id);
    expect(setField).toHaveBeenLastCalledWith("accountId", CASH.id);

    await userEvent.selectOptions(account, "Sense compte");
    expect(setField).toHaveBeenLastCalledWith("accountId", NO_ACCOUNT);
  });

  it("shows the account error under the field", () => {
    renderFields({ accountId: "El compte Compte antic està tancat." });

    expect(screen.getByRole("alert").textContent).toBe("El compte Compte antic està tancat.");
  });
});
