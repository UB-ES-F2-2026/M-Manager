// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { AccountChoice, AccountOption } from "../../lib/accountOptions";
import { formatMoney } from "../../lib/money";
import AccountField from "./AccountField";

// US3.5 (#279): the one account dropdown of every form.

afterEach(cleanup);

const BANK: AccountOption = {
  id: "bank" as Id<"assets">,
  name: "Compte nòmina",
  label: "Compte nòmina",
  balanceCents: 100000,
};
const OLD: AccountOption = {
  id: "old" as Id<"assets">,
  name: "Compte antic",
  label: "Compte antic (tancat)",
  balanceCents: 0,
};

function renderField(props: Partial<Parameters<typeof AccountField>[0]> = {}) {
  const onChange = vi.fn<(value: AccountChoice) => void>();
  render(<AccountField accounts={[BANK, OLD]} value="" onChange={onChange} {...props} />);
  return onChange;
}

function optionTexts(): string[] {
  return screen.getAllByRole("option").map((option) => option.textContent ?? "");
}

describe("AccountField", () => {
  it("shows «Sense compte» first and each account with its balance by default", () => {
    renderField();

    expect(screen.getByRole("combobox", { name: "Compte" })).toBeTruthy();
    expect(optionTexts()).toEqual([
      "Sense compte",
      `Compte nòmina · ${formatMoney(100000)}`,
      `Compte antic (tancat) · ${formatMoney(0)}`,
    ]);
  });

  it("can put «Sense compte» last", () => {
    renderField({ label: "Pagat des de", noAccount: "last" });

    expect(optionTexts().at(-1)).toBe("Sense compte");
  });

  it("asks to choose an account when one is required", () => {
    renderField({ label: "Des de", noAccount: "none" });

    const placeholder = screen.getByRole("option", { name: "Tria un compte" }) as HTMLOptionElement;
    expect(placeholder.disabled).toBe(true);
    expect(screen.queryByRole("option", { name: "Sense compte" })).toBeNull();
  });

  it("tells which account was chosen", async () => {
    const onChange = renderField();

    await userEvent.selectOptions(screen.getByRole("combobox"), "bank");

    expect(onChange).toHaveBeenCalledWith("bank");
  });

  it("shows the error under the field", () => {
    renderField({ error: "No hi ha prou saldo" });

    expect(screen.getByRole("alert").textContent).toBe("No hi ha prou saldo");
    expect(screen.getByRole("combobox").getAttribute("aria-invalid")).toBe("true");
  });
});
