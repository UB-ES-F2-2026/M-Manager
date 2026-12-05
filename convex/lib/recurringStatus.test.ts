import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import {
  ACTION_MSG,
  RECURRENCE_ACTIONS,
  RECURRENCE_STATUS,
  assertRecurringAction,
  recurringStatusValidator,
  ruleStatus,
  type RecurrenceAction,
  type RecurrenceStatus,
} from "./recurringStatus";

// US2.6 · States of a recurring payment and what can be done in each one.

describe("RECURRENCE_STATUS", () => {
  it("has active, paused and finished", () => {
    expect(RECURRENCE_STATUS).toEqual(["active", "paused", "finished"]);
  });

  it("keeps the Convex validator in sync with the exported list", () => {
    const fromValidator = recurringStatusValidator.members.map((member) => member.value);
    expect(fromValidator).toEqual([...RECURRENCE_STATUS]);
  });
});

describe("ruleStatus", () => {
  it("treats a rule without status (saved before US2.6) as active", () => {
    expect(ruleStatus({})).toBe("active");
  });

  it.each(RECURRENCE_STATUS)("returns the stored status %s", (status) => {
    expect(ruleStatus({ status })).toBe(status);
  });
});

/** Every action × state combination and whether it is allowed. */
const ALLOWED: Record<RecurrenceAction, readonly RecurrenceStatus[]> = {
  edit: ["active", "paused"],
  pause: ["active"],
  resume: ["paused"],
  finish: ["active", "paused"],
};

const cases = RECURRENCE_ACTIONS.flatMap((action) =>
  RECURRENCE_STATUS.map((status) => ({
    action,
    status,
    allowed: ALLOWED[action].includes(status),
  })),
);

describe("assertRecurringAction", () => {
  it("covers the 12 action × state combinations", () => {
    expect(cases).toHaveLength(12);
  });

  it.each(cases.filter((c) => c.allowed))("allows $action when $status", ({ action, status }) => {
    expect(() => assertRecurringAction(status, action)).not.toThrow();
  });

  it.each(cases.filter((c) => !c.allowed))(
    "rejects $action when $status with INVALID_ACTION",
    ({ action, status }) => {
      let error: unknown;
      try {
        assertRecurringAction(status, action);
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(ConvexError);
      expect((error as ConvexError<{ code: string; message: string }>).data).toEqual({
        code: "INVALID_ACTION",
        message: ACTION_MSG,
      });
    },
  );

  it("a finished rule accepts no action at all", () => {
    for (const action of RECURRENCE_ACTIONS) {
      expect(() => assertRecurringAction("finished", action)).toThrow(ConvexError);
    }
  });
});
