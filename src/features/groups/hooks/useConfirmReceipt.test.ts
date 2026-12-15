import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  INVALID_ACCOUNT_MESSAGE,
  SETTLEMENT_NOT_FOUND_MESSAGE,
  SETTLEMENT_NOT_PENDING_MESSAGE,
} from "../../../../convex/groups";
import { NO_ACCOUNT } from "../../../lib/accountOptions";
import { attemptConfirmReceipt, CONFIRM_RECEIPT_ERROR_MESSAGE } from "./useConfirmReceipt";

const SETTLEMENT = "settlement-1" as Id<"groupSettlements">;
const PAYROLL = "asset-payroll" as Id<"assets">;

describe("attemptConfirmReceipt", () => {
  it("sends the chosen account and returns null", async () => {
    const confirm = vi.fn().mockResolvedValue(null);

    await expect(attemptConfirmReceipt(confirm, SETTLEMENT, PAYROLL)).resolves.toBeNull();
    expect(confirm).toHaveBeenCalledWith({ settlementId: SETTLEMENT, accountId: PAYROLL });
  });

  it("sends no account for «Sense compte»", async () => {
    const confirm = vi.fn().mockResolvedValue(null);

    await expect(attemptConfirmReceipt(confirm, SETTLEMENT, NO_ACCOUNT)).resolves.toBeNull();
    expect(confirm).toHaveBeenCalledWith({ settlementId: SETTLEMENT });
  });

  it.each([
    ["NOT_FOUND", SETTLEMENT_NOT_FOUND_MESSAGE],
    ["SETTLEMENT_NOT_PENDING", SETTLEMENT_NOT_PENDING_MESSAGE],
    ["INVALID_ACCOUNT", INVALID_ACCOUNT_MESSAGE],
  ])("returns the backend message for %s", async (code, message) => {
    const confirm = vi.fn().mockRejectedValue(new ConvexError({ code, message }));

    await expect(attemptConfirmReceipt(confirm, SETTLEMENT, PAYROLL)).resolves.toBe(message);
  });

  it("returns a generic message for any other error", async () => {
    const confirm = vi.fn().mockRejectedValue(new Error("network"));

    await expect(attemptConfirmReceipt(confirm, SETTLEMENT, PAYROLL)).resolves.toBe(
      CONFIRM_RECEIPT_ERROR_MESSAGE,
    );
  });
});
