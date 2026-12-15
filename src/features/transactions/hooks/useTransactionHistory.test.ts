import { describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  buildHistoryQueryArgs,
  EMPTY_HISTORY_FILTERS,
  filterByAccount,
  filterByKind,
  groupTransactionsByDay,
  hasActiveFilters,
  INVALID_RANGE_MESSAGE,
  isRecurringTransaction,
  MOVEMENT_KIND_OPTIONS,
  parseDayInput,
  withKnownAccount,
  type Transaction,
} from "./useTransactionHistory";

let nextId = 0;

/** Builds a stored transaction; dates are local time so tests ignore the time zone. */
function transaction(date: Date, overrides: Partial<Transaction> = {}): Transaction {
  nextId += 1;
  return {
    _id: `transaction${nextId}` as Id<"transactions">,
    _creationTime: date.getTime(),
    userId: "user1" as Id<"users">,
    type: "expense",
    amountCents: 1250,
    date: date.getTime(),
    category: "groceries",
    concept: `Moviment ${nextId}`,
    ...overrides,
  };
}

describe("groupTransactionsByDay", () => {
  it("returns no groups when there are no transactions", () => {
    expect(groupTransactionsByDay([])).toEqual([]);
  });

  it("puts transactions of the same day together, keeping their order", () => {
    const evening = transaction(new Date(2026, 10, 1, 20, 15));
    const morning = transaction(new Date(2026, 10, 1, 8, 5));

    expect(groupTransactionsByDay([evening, morning])).toEqual([
      { dayStartMs: new Date(2026, 10, 1).getTime(), transactions: [evening, morning] },
    ]);
  });

  it("starts a new group for each day, newest day first", () => {
    const today = transaction(new Date(2026, 10, 1, 9, 0));
    const yesterdayLate = transaction(new Date(2026, 9, 31, 23, 59));
    const yesterdayEarly = transaction(new Date(2026, 9, 31, 0, 1), { type: "income" });
    const lastWeek = transaction(new Date(2026, 9, 25, 12, 0));

    const days = groupTransactionsByDay([today, yesterdayLate, yesterdayEarly, lastWeek]);

    expect(days.map((day) => day.dayStartMs)).toEqual([
      new Date(2026, 10, 1).getTime(),
      new Date(2026, 9, 31).getTime(),
      new Date(2026, 9, 25).getTime(),
    ]);
    expect(days[1].transactions).toEqual([yesterdayLate, yesterdayEarly]);
  });
});

describe("parseDayInput", () => {
  it("returns local midnight of the chosen day", () => {
    expect(parseDayInput("2026-11-01")).toBe(new Date(2026, 10, 1).getTime());
  });

  it("returns null for empty values, other formats and days that do not exist", () => {
    expect(parseDayInput("")).toBeNull();
    expect(parseDayInput("01/11/2026")).toBeNull();
    expect(parseDayInput("2026-02-30")).toBeNull();
  });
});

describe("buildHistoryQueryArgs", () => {
  it("asks for the whole history when no filter is set", () => {
    expect(buildHistoryQueryArgs(EMPTY_HISTORY_FILTERS)).toEqual({ args: {} });
  });

  it("includes the whole of both days of the range", () => {
    const { args } = buildHistoryQueryArgs({
      ...EMPTY_HISTORY_FILTERS,
      from: "2026-10-01",
      to: "2026-10-31",
    });

    expect(args).toEqual({
      from: new Date(2026, 9, 1).getTime(),
      to: new Date(2026, 10, 1).getTime() - 1,
    });
  });

  it("accepts a range of a single day and a range with only one end", () => {
    const sameDay = buildHistoryQueryArgs({
      ...EMPTY_HISTORY_FILTERS,
      from: "2026-11-01",
      to: "2026-11-01",
    });
    expect(sameDay.args).toEqual({
      from: new Date(2026, 10, 1).getTime(),
      to: new Date(2026, 10, 1, 23, 59, 59, 999).getTime(),
    });

    expect(buildHistoryQueryArgs({ ...EMPTY_HISTORY_FILTERS, to: "2026-11-01" }).args).toEqual({
      to: new Date(2026, 10, 1, 23, 59, 59, 999).getTime(),
    });
  });

  it("passes the chosen category", () => {
    expect(buildHistoryQueryArgs({ ...EMPTY_HISTORY_FILTERS, category: "leisure" })).toEqual({
      args: { category: "leisure" },
    });
  });

  it("does not query when the start date is after the end date", () => {
    expect(
      buildHistoryQueryArgs({ ...EMPTY_HISTORY_FILTERS, from: "2026-11-02", to: "2026-11-01" }),
    ).toEqual({ args: null, rangeError: INVALID_RANGE_MESSAGE });
  });
});

describe("hasActiveFilters", () => {
  it("is false only when every filter is empty", () => {
    expect(hasActiveFilters(EMPTY_HISTORY_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_HISTORY_FILTERS, from: "2026-11-01" })).toBe(true);
    expect(hasActiveFilters({ ...EMPTY_HISTORY_FILTERS, category: "salary" })).toBe(true);
    expect(
      hasActiveFilters({ ...EMPTY_HISTORY_FILTERS, accountId: "bank" as Id<"assets"> }),
    ).toBe(true);
    expect(hasActiveFilters({ ...EMPTY_HISTORY_FILTERS, kind: "recurring" })).toBe(true);
    expect(hasActiveFilters({ ...EMPTY_HISTORY_FILTERS, kind: "oneOff" })).toBe(true);
  });
});

describe("filterByAccount", () => {
  const bank = "bank" as Id<"assets">;
  const cash = "cash" as Id<"assets">;
  const fromBank = transaction(new Date(2026, 10, 3), { accountId: bank });
  const fromCash = transaction(new Date(2026, 10, 2), { accountId: cash });
  const noAccount = transaction(new Date(2026, 10, 1));

  it("keeps only the movements of the chosen account (US3.5 AC4)", () => {
    expect(filterByAccount([fromBank, fromCash, noAccount], bank)).toEqual([fromBank]);
  });

  it("keeps every movement when no account is chosen", () => {
    expect(filterByAccount([fromBank, fromCash, noAccount], "")).toEqual([
      fromBank,
      fromCash,
      noAccount,
    ]);
  });
});

describe("withKnownAccount", () => {
  const bank = "bank" as Id<"assets">;
  const deleted = "deleted" as Id<"assets">;

  it("keeps the account filter when the account is in the list", () => {
    const filters = { ...EMPTY_HISTORY_FILTERS, accountId: bank };
    expect(withKnownAccount(filters, [bank])).toBe(filters);
  });

  it("ignores an account that is not in the list, e.g. from an old ?account= link", () => {
    const filters = { ...EMPTY_HISTORY_FILTERS, category: "salary" as const, accountId: deleted };
    expect(withKnownAccount(filters, [bank])).toEqual({ ...filters, accountId: "" });
  });
});

describe("movement kind filter (US2.6)", () => {
  const recurringId = "rule1" as Id<"recurringTransactions">;
  const netflix = transaction(new Date(2026, 11, 7, 9, 0), { recurringId });
  const groceries = transaction(new Date(2026, 11, 7, 8, 0));
  const salary = transaction(new Date(2026, 11, 6, 9, 0), { type: "income", recurringId });
  const cinema = transaction(new Date(2026, 11, 6, 8, 0), { category: "leisure" });
  const history = [netflix, groceries, salary, cinema];

  it("offers «Tots» first, then only recurring and only one-off", () => {
    expect(MOVEMENT_KIND_OPTIONS.map((option) => option.label)).toEqual([
      "Tots",
      "Només recurrents",
      "Només puntuals",
    ]);
    expect(EMPTY_HISTORY_FILTERS.kind).toBe("all");
  });

  it("counts a movement as recurring only when it is linked to a recurring payment", () => {
    expect(isRecurringTransaction(netflix)).toBe(true);
    expect(isRecurringTransaction(groceries)).toBe(false);
  });

  it("keeps every movement with «Tots»", () => {
    expect(filterByKind(history, "all")).toEqual(history);
  });

  it("keeps only the recurring movements, in order", () => {
    expect(filterByKind(history, "recurring")).toEqual([netflix, salary]);
  });

  it("keeps only the one-off movements, in order", () => {
    expect(filterByKind(history, "oneOff")).toEqual([groceries, cinema]);
  });

  it("does not send the kind to the backend", () => {
    expect(buildHistoryQueryArgs({ ...EMPTY_HISTORY_FILTERS, kind: "recurring" })).toEqual({
      args: {},
    });
  });

  it("leaves no empty days after filtering", () => {
    const days = groupTransactionsByDay(filterByKind([netflix, cinema], "recurring"));
    expect(days).toEqual([
      { dayStartMs: new Date(2026, 11, 7).getTime(), transactions: [netflix] },
    ]);
  });
});