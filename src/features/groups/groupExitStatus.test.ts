import { describe, expect, it } from "vitest";
import { PENDING_BALANCE_MESSAGE, PENDING_DEBTS_MESSAGE } from "../../../convex/groups";
import { EXIT_BLOCKED_REASONS, groupExitStatus } from "./groupExitStatus";

const EVEN = [
  { userId: "anna", balanceCents: 0 },
  { userId: "pau", balanceCents: 0 },
];
const OTHERS_OWE = [
  { userId: "anna", balanceCents: 0 },
  { userId: "pau", balanceCents: 500 },
  { userId: "marc", balanceCents: -500 },
];
const ENABLED = { disabled: false, reason: null };

describe("groupExitStatus", () => {
  it("uses the same texts as the backend", () => {
    expect(EXIT_BLOCKED_REASONS).toEqual({
      close: PENDING_DEBTS_MESSAGE,
      leave: PENDING_BALANCE_MESSAGE,
    });
  });

  it("lets everyone out when all members are even", () => {
    expect(groupExitStatus("close", EVEN, "anna")).toEqual(ENABLED);
    expect(groupExitStatus("leave", EVEN, "anna")).toEqual(ENABLED);
  });

  it("with debts between others, blocks closing but not leaving", () => {
    expect(groupExitStatus("close", OTHERS_OWE, "anna")).toEqual({
      disabled: true,
      reason: PENDING_DEBTS_MESSAGE,
    });
    expect(groupExitStatus("leave", OTHERS_OWE, "anna")).toEqual(ENABLED);
  });

  it.each(["pau", "marc"])("blocks leaving when %s is owed or owes money", (userId) => {
    expect(groupExitStatus("leave", OTHERS_OWE, userId)).toEqual({
      disabled: true,
      reason: PENDING_BALANCE_MESSAGE,
    });
  });

  it("is disabled without a reason while the data loads", () => {
    const loading = { disabled: true, reason: null };
    expect(groupExitStatus("close", undefined, "anna")).toEqual(loading);
    expect(groupExitStatus("leave", EVEN, undefined)).toEqual(loading);
  });
});
