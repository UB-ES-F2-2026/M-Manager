import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  INSUFFICIENT_BALANCE_MESSAGE,
  INVALID_ACCOUNT_MESSAGE,
  TRANSFER_NOT_PENDING_MESSAGE,
} from "../../../../convex/groups";
import { NO_ACCOUNT } from "../../../lib/accountOptions";
import { insufficientBalanceMessage } from "../settleDebtTexts";
import { attemptSettleDebt, SETTLE_DEBT_ERROR_MESSAGE } from "./useSettleDebt";

const transfer = {
  fromUserId: "user-anna" as Id<"users">,
  toUserId: "user-pau" as Id<"users">,
  amountCents: 2550,
  fromName: "Anna",
  toName: "Pau",
};

const payroll = "asset-payroll" as Id<"assets">;

describe("attemptSettleDebt", () => {
  it("sends the transfer to settleDebt and returns null", async () => {
    const settleDebt = vi.fn().mockResolvedValue("settlement-1");

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer)).resolves.toBeNull();
    expect(settleDebt).toHaveBeenCalledWith({
      groupId: "group-1",
      fromUserId: "user-anna",
      toUserId: "user-pau",
      amountCents: 2550,
    });
  });

  it("returns the backend message when the debt is no longer pending", async () => {
    const settleDebt = vi
      .fn()
      .mockRejectedValue(
        new ConvexError({ code: "TRANSFER_NOT_PENDING", message: TRANSFER_NOT_PENDING_MESSAGE }),
      );

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer)).resolves.toBe(
      TRANSFER_NOT_PENDING_MESSAGE,
    );
  });

  it("returns the backend message when the group is not found", async () => {
    const settleDebt = vi
      .fn()
      .mockRejectedValue(new ConvexError({ code: "NOT_FOUND", message: "No s'ha trobat el grup." }));

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer)).resolves.toBe(
      "No s'ha trobat el grup.",
    );
  });

  it("returns the backend message when the group was closed meanwhile (US4.4)", async () => {
    const settleDebt = vi
      .fn()
      .mockRejectedValue(
        new ConvexError({ code: "GROUP_CLOSED", message: "Aquest grup està tancat." }),
      );

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer)).resolves.toBe(
      "Aquest grup està tancat.",
    );
  });

  it("returns a generic message for other backend errors", async () => {
    const settleDebt = vi
      .fn()
      .mockRejectedValue(new ConvexError({ code: "INVALID_AMOUNT", message: "Import invàlid." }));

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer)).resolves.toBe(
      SETTLE_DEBT_ERROR_MESSAGE,
    );
  });

  it("returns a generic message when the request fails", async () => {
    const settleDebt = vi.fn().mockRejectedValue(new Error("Network error"));

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer)).resolves.toBe(
      SETTLE_DEBT_ERROR_MESSAGE,
    );
  });
});

describe("attemptSettleDebt · «Pagat des de» (US4.5)", () => {
  it("sends the chosen account as fromAccountId", async () => {
    const settleDebt = vi.fn().mockResolvedValue("settlement-1");

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer, payroll)).resolves.toBeNull();
    expect(settleDebt).toHaveBeenCalledWith({
      groupId: "group-1",
      fromUserId: "user-anna",
      toUserId: "user-pau",
      amountCents: 2550,
      fromAccountId: payroll,
    });
  });

  it("AC4: «Sense compte» sends no account, as in US4.3", async () => {
    const settleDebt = vi.fn().mockResolvedValue("settlement-1");

    await attemptSettleDebt(settleDebt, "group-1", transfer, NO_ACCOUNT);

    expect(settleDebt.mock.calls[0][0]).not.toHaveProperty("fromAccountId");
  });

  it("AC1: says which account is short of balance and how much it has", async () => {
    const settleDebt = vi.fn().mockRejectedValue(
      new ConvexError({
        code: "INSUFFICIENT_BALANCE",
        message: INSUFFICIENT_BALANCE_MESSAGE,
        accountName: "Compte nòmina",
        balanceCents: 2000,
      }),
    );

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer, payroll)).resolves.toBe(
      insufficientBalanceMessage("Compte nòmina", 2000),
    );
  });

  it("returns the backend message when the account cannot be used", async () => {
    const settleDebt = vi
      .fn()
      .mockRejectedValue(
        new ConvexError({ code: "INVALID_ACCOUNT", message: INVALID_ACCOUNT_MESSAGE }),
      );

    await expect(attemptSettleDebt(settleDebt, "group-1", transfer, payroll)).resolves.toBe(
      INVALID_ACCOUNT_MESSAGE,
    );
  });
});
