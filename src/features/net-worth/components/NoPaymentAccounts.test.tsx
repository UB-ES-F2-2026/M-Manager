// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import NoPaymentAccounts from "./NoPaymentAccounts";

// US3.4: «Compte d'origen» of a debt payment without any open account.

afterEach(cleanup);

describe("NoPaymentAccounts", () => {
  it("offers to add an account", () => {
    render(
      <MemoryRouter>
        <NoPaymentAccounts />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText(/Encara no tens cap compte ni efectiu/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Afegir un compte" }).getAttribute("href")).toBe(
      "/net-worth/new",
    );
  });
});
