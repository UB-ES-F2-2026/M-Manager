// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import AccountActions from "./AccountActions";

// US3.5: «Veure'n els moviments» and «Tancar el compte» on «Editar actiu».

const closeAccount = vi.fn();
vi.mock("convex/react", () => ({ useMutation: () => closeAccount }));

afterEach(cleanup);
beforeEach(() => closeAccount.mockReset().mockResolvedValue(null));

function account(amountCents: number): Doc<"assets"> {
  return {
    _id: "bank" as Id<"assets">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    name: "Compte nòmina",
    type: "bankAccount",
    amountCents,
  };
}

function renderActions(amountCents: number, onClosed = vi.fn()) {
  render(
    <MemoryRouter>
      <AccountActions account={account(amountCents)} onClosed={onClosed} />
    </MemoryRouter>,
  );
  return onClosed;
}

describe("AccountActions", () => {
  it("opens the history filtered by the account", () => {
    renderActions(0);

    expect(
      screen.getByRole("link", { name: "Veure'n els moviments" }).getAttribute("href"),
    ).toBe("/transactions?account=bank");
  });

  it("closes an account with balance 0 after confirming (AC4)", async () => {
    const onClosed = renderActions(0);

    await userEvent.click(screen.getByRole("button", { name: "Tancar el compte" }));
    await userEvent.click(
      screen.getAllByRole("button", { name: "Tancar el compte" }).at(-1) as HTMLElement,
    );

    expect(closeAccount).toHaveBeenCalledWith({ assetId: "bank" });
    expect(onClosed).toHaveBeenCalled();
  });

  it("does not let an account with money be closed, and says why (AC4)", () => {
    renderActions(95000);

    const button = screen.getByRole("button", { name: "Tancar el compte" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Només es pot tancar un compte amb saldo 0/)).toBeTruthy();
  });
});
