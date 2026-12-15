import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { formatMoney } from "../../../lib/money";
import {
  CLOSE_ERROR_MESSAGE,
  closeBlockedReason,
  getCloseAccountError,
  isOpenAccount,
} from "./useCloseAccount";

// US3.5: closing an account from «Editar actiu».

describe("isOpenAccount", () => {
  it("is true for open bank accounts and cash only", () => {
    expect(isOpenAccount({ type: "bankAccount" })).toBe(true);
    expect(isOpenAccount({ type: "cash" })).toBe(true);
    expect(isOpenAccount({ type: "bankAccount", closedAt: 1 })).toBe(false);
    expect(isOpenAccount({ type: "investment" })).toBe(false);
  });
});

describe("closeBlockedReason", () => {
  it("lets an account with balance 0 be closed (AC4)", () => {
    expect(closeBlockedReason({ amountCents: 0 })).toBeNull();
  });

  it("explains why an account with money cannot be closed (AC4)", () => {
    expect(closeBlockedReason({ amountCents: 95000 })).toBe(
      `Només es pot tancar un compte amb saldo 0. Ara hi tens ${formatMoney(95000)}.`,
    );
  });
});

describe("getCloseAccountError", () => {
  it("shows the backend reason", () => {
    const error = new ConvexError({
      code: "ACCOUNT_NOT_EMPTY",
      message: "Només es pot tancar un compte amb saldo 0.",
    });
    expect(getCloseAccountError(error)).toBe("Només es pot tancar un compte amb saldo 0.");
  });

  it("asks to try again for any other failure", () => {
    expect(getCloseAccountError(new Error("network"))).toBe(CLOSE_ERROR_MESSAGE);
    expect(
      getCloseAccountError(new ConvexError({ code: "UNAUTHENTICATED", message: "Inicia sessió." })),
    ).toBe(CLOSE_ERROR_MESSAGE);
  });
});
