import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { canTransfer, selectTransferAccounts } from "./transferAccounts";

function asset(id: string, type: Doc<"assets">["type"]): Doc<"assets"> {
  return {
    _id: id as Id<"assets">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    name: id,
    type,
    amountCents: 10000,
  };
}

describe("selectTransferAccounts", () => {
  it("keeps only bank accounts and cash, in their order", () => {
    const assets = [
      asset("current", "bankAccount"),
      asset("fund", "investment"),
      asset("wallet", "cash"),
      asset("flat", "realEstate"),
      asset("car", "vehicle"),
      asset("savings", "bankAccount"),
    ];
    expect(selectTransferAccounts(assets).map((account) => account._id)).toEqual([
      "current",
      "wallet",
      "savings",
    ]);
  });
});

describe("canTransfer", () => {
  it("needs at least two accounts", () => {
    expect(canTransfer([])).toBe(false);
    expect(canTransfer([asset("current", "bankAccount")])).toBe(false);
    expect(canTransfer([asset("current", "bankAccount"), asset("wallet", "cash")])).toBe(true);
  });
});
