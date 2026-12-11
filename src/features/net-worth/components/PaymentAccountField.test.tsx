// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import PaymentAccountField from "./PaymentAccountField";

// US3.4: «Compte d'origen» of a debt payment.

afterEach(cleanup);

function account(id: string, name: string, amountCents: number): Doc<"assets"> {
  return {
    _id: id as Id<"assets">,
    _creationTime: 0,
    userId: "user1" as Id<"users">,
    name,
    type: "bankAccount",
    amountCents,
  };
}

const ACCOUNTS = [account("bank", "Compte corrent", 325000), account("cash", "Efectiu", 30000)];

function renderField(props: Partial<Parameters<typeof PaymentAccountField>[0]> = {}) {
  const onChange = vi.fn();
  render(
    <MemoryRouter>
      <PaymentAccountField accounts={ACCOUNTS} value="" onChange={onChange} {...props} />
    </MemoryRouter>,
  );
  return onChange;
}

describe("PaymentAccountField", () => {
  it("lists each account with its balance", () => {
    renderField();

    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual([
      "Tria un compte",
      `Compte corrent · ${formatMoney(325000)}`,
      `Efectiu · ${formatMoney(30000)}`,
    ]);
  });

  it("tells which account was chosen", async () => {
    const onChange = renderField();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Compte d'origen" }), "cash");

    expect(onChange).toHaveBeenCalledWith("cash");
  });

  it("shows the error under the field", () => {
    renderField({ error: "No hi ha prou saldo" });

    expect(screen.getByRole("alert").textContent).toBe("No hi ha prou saldo");
  });

  it("offers to add an account when there is none", () => {
    renderField({ accounts: [] });

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText(/Encara no tens cap compte ni efectiu/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Afegir un compte" }).getAttribute("href")).toBe(
      "/net-worth/new",
    );
  });
});
