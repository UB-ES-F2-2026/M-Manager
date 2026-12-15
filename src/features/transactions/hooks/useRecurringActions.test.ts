import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ACTION_MSG } from "../../../../convex/lib/recurringStatus";
import { ACTION_ERROR_MESSAGE, attemptRecurringAction } from "./useRecurringActions";

// US2.6: pause, resume and finish a recurring payment.

const recurringId = "rule-1" as Id<"recurringTransactions">;

describe("attemptRecurringAction", () => {
  it("runs the action for the recurring payment and returns null", async () => {
    const run = vi.fn().mockResolvedValue(null);

    await expect(attemptRecurringAction(run, recurringId)).resolves.toBeNull();
    expect(run).toHaveBeenCalledWith({ recurringId });
  });

  it("shows the backend message when the action is not valid in this state", async () => {
    const run = vi
      .fn()
      .mockRejectedValue(new ConvexError({ code: "INVALID_ACTION", message: ACTION_MSG }));

    await expect(attemptRecurringAction(run, recurringId)).resolves.toBe(ACTION_MSG);
  });

  it("shows the backend message when the recurring payment is not found", async () => {
    const run = vi.fn().mockRejectedValue(
      new ConvexError({ code: "NOT_FOUND", message: "No s'ha trobat aquest recurrent." }),
    );

    await expect(attemptRecurringAction(run, recurringId)).resolves.toBe(
      "No s'ha trobat aquest recurrent.",
    );
  });

  it("returns a generic message when the request fails", async () => {
    const run = vi.fn().mockRejectedValue(new Error("Network error"));

    await expect(attemptRecurringAction(run, recurringId)).resolves.toBe(ACTION_ERROR_MESSAGE);
  });
});
