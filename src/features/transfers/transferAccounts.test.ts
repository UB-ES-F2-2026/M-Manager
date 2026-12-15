import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { selectAccountOptions } from "../../lib/accountOptions";
import { canTransfer } from "./transferAccounts";

function asset(id: string, type: Doc<"assets">["type"], closedAt?: number): Doc<"assets"> {
  return {
    _id: id as Id<"assets">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    name: id,
    type,
    amountCents: 10000,
    ...(closedAt === undefined ? {} : { closedAt }),
  };
}

describe("canTransfer", () => {
  it("needs at least two accounts", () => {
    expect(canTransfer(selectAccountOptions([]))).toBe(false);
    expect(canTransfer(selectAccountOptions([asset("current", "bankAccount")]))).toBe(false);
    expect(
      canTransfer(selectAccountOptions([asset("current", "bankAccount"), asset("wallet", "cash")])),
    ).toBe(true);
  });

  it("only counts open accounts (US3.5)", () => {
    const assets = [asset("current", "bankAccount"), asset("old", "bankAccount", 1)];
    expect(canTransfer(selectAccountOptions(assets))).toBe(false);
  });
});
