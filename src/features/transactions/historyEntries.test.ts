import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  groupEntriesByDay,
  mergeHistoryEntries,
  transferListArgs,
  type HistoryTransfer,
} from "./historyEntries";
import type { Transaction } from "./hooks/useTransactionHistory";

// US3.6 · AC3: transfers show up in the history with the movements.

function transaction(id: string, date: Date, creationTime = 0): Transaction {
  return {
    _id: id as Id<"transactions">,
    _creationTime: creationTime,
    userId: "user-1" as Id<"users">,
    type: "expense",
    amountCents: 1250,
    date: date.getTime(),
    category: "groceries",
    concept: id,
  };
}

function transfer(id: string, date: Date, creationTime = 0): HistoryTransfer {
  return {
    _id: id as Id<"transfers">,
    _creationTime: creationTime,
    userId: "user-1" as Id<"users">,
    fromAccountId: "current" as Id<"assets">,
    toAccountId: "savings" as Id<"assets">,
    amountCents: 20000,
    date: date.getTime(),
    concept: "Transferència",
    fromAccountName: "Compte corrent",
    toAccountName: "Estalvi",
  };
}

function ids(entries: ReturnType<typeof mergeHistoryEntries>): string[] {
  return entries.map((entry) =>
    entry.kind === "transaction" ? entry.transaction._id : entry.transfer._id,
  );
}

describe("transferListArgs", () => {
  it("passes the date range on", () => {
    expect(transferListArgs({})).toEqual({});
    expect(transferListArgs({ from: 1, to: 2 })).toEqual({ from: 1, to: 2 });
  });

  it("leaves transfers out with a category filter, because they have none", () => {
    expect(transferListArgs({ category: "groceries" })).toBeNull();
  });

  it("asks for the transfers of one account, as origin or destination", () => {
    const accountId = "savings" as Id<"assets">;
    expect(transferListArgs({ from: 1 }, accountId)).toEqual({ from: 1, accountId });
  });
});

describe("mergeHistoryEntries", () => {
  it("puts movements and transfers in one list, newest first", () => {
    const merged = mergeHistoryEntries(
      [transaction("t-evening", new Date(2026, 11, 11, 20)), transaction("t-old", new Date(2026, 11, 9))],
      [transfer("tr-noon", new Date(2026, 11, 11, 12))],
    );

    expect(ids(merged)).toEqual(["t-evening", "tr-noon", "t-old"]);
  });

  it("puts the one added last on top when the date is the same", () => {
    const sameDate = new Date(2026, 11, 11, 12);
    const merged = mergeHistoryEntries(
      [transaction("t-first", sameDate, 1)],
      [transfer("tr-second", sameDate, 2)],
    );

    expect(ids(merged)).toEqual(["tr-second", "t-first"]);
  });
});

describe("groupEntriesByDay", () => {
  it("groups the entries of each local day, keeping their order", () => {
    const days = groupEntriesByDay(
      mergeHistoryEntries(
        [transaction("t-evening", new Date(2026, 11, 11, 20)), transaction("t-old", new Date(2026, 11, 9))],
        [transfer("tr-noon", new Date(2026, 11, 11, 12))],
      ),
    );

    expect(days.map((day) => day.dayStartMs)).toEqual([
      new Date(2026, 11, 11).getTime(),
      new Date(2026, 11, 9).getTime(),
    ]);
    expect(days[0].entries.map((entry) => entry.kind)).toEqual(["transaction", "transfer"]);
  });

  it("splits the entries at local midnight", () => {
    const days = groupEntriesByDay(
      mergeHistoryEntries(
        [
          transaction("t-late", new Date(2026, 9, 31, 23, 59)),
          transaction("t-early", new Date(2026, 10, 1, 0, 1)),
        ],
        [],
      ),
    );

    expect(days.map((day) => day.dayStartMs)).toEqual([
      new Date(2026, 10, 1).getTime(),
      new Date(2026, 9, 31).getTime(),
    ]);
  });

  it("returns no days when there is nothing", () => {
    expect(groupEntriesByDay([])).toEqual([]);
  });
});
