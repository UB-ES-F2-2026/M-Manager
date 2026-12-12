import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import { attemptDeleteTransfer, DELETE_TRANSFER_ERROR_MESSAGE } from "./useDeleteTransfer";

// US3.6 · AC4: deleting a transfer puts both balances back.

const transferId = "transfer-1" as Id<"transfers">;

describe("attemptDeleteTransfer", () => {
  it("deletes the transfer and returns null", async () => {
    const remove = vi.fn().mockResolvedValue(null);

    await expect(attemptDeleteTransfer(remove, transferId)).resolves.toBeNull();
    expect(remove).toHaveBeenCalledWith({ transferId });
  });

  it("explains when the destination no longer has the money", async () => {
    const remove = vi.fn().mockRejectedValue(
      new ConvexError({
        code: "INSUFFICIENT_BALANCE",
        message: "No hi ha prou saldo al compte.",
        balanceCents: 5000,
        accountName: "Estalvi",
      }),
    );

    await expect(attemptDeleteTransfer(remove, transferId)).resolves.toBe(
      `No hi ha prou saldo a Estalvi (${formatMoney(5000)}).`,
    );
  });

  it("shows the backend message when the transfer is not found", async () => {
    const remove = vi.fn().mockRejectedValue(
      new ConvexError({ code: "NOT_FOUND", message: "No s'ha trobat aquesta transferència." }),
    );

    await expect(attemptDeleteTransfer(remove, transferId)).resolves.toBe(
      "No s'ha trobat aquesta transferència.",
    );
  });

  it("asks to try again for any other failure", async () => {
    const remove = vi.fn().mockRejectedValue(new Error("network"));

    await expect(attemptDeleteTransfer(remove, transferId)).resolves.toBe(
      DELETE_TRANSFER_ERROR_MESSAGE,
    );
  });
});
