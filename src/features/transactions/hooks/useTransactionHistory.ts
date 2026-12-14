import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import type { TransactionCategory } from "../../../../convex/lib/transactionCategories";
import { startOfDay } from "../../../lib/dates";
import {
  groupEntriesByDay,
  mergeHistoryEntries,
  transferListArgs,
  type HistoryDay,
} from "../historyEntries";

export type Transaction = Doc<"transactions">;

/** Transactions of one calendar day, in the order they came from the backend. */
export type TransactionDay = {
  /** Local midnight of the day, in ms. */
  dayStartMs: number;
  transactions: Transaction[];
};

/**
 * «Tipus de moviment» filter (US2.6): every movement, only the recurring ones
 * (linked to a recurring payment through `recurringId`) or only the one-off ones.
 */
export type MovementKind = "all" | "recurring" | "oneOff";

/** Options of «Tipus de moviment», in the order they are shown. */
export const MOVEMENT_KIND_OPTIONS: { value: MovementKind; label: string }[] = [
  { value: "all", label: "Tots" },
  { value: "recurring", label: "Només recurrents" },
  { value: "oneOff", label: "Només puntuals" },
];

/** Filter values as the form holds them: dates as "YYYY-MM-DD", "" when not set. */
export type HistoryFilters = {
  from: string;
  to: string;
  category: TransactionCategory | "";
  /** «Compte» filter (US3.5): the account, or "" for every movement. */
  accountId: Id<"assets"> | "";
  kind: MovementKind;
};

/** Arguments of `api.transactions.list`. */
export type HistoryQueryArgs = {
  from?: number;
  to?: number;
  category?: TransactionCategory;
};

export const EMPTY_HISTORY_FILTERS: HistoryFilters = {
  from: "",
  to: "",
  category: "",
  accountId: "",
  kind: "all",
};

/** Same text the backend uses for INVALID_DATE_RANGE. */
export const INVALID_RANGE_MESSAGE = "La data d'inici no pot ser posterior a la data de fi.";

/** "YYYY-MM-DD" → local midnight of that day in ms, or null if it is not a real day. */
export function parseDayInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date.getTime();
}

/**
 * Turns the filter form into query arguments. Both days are inclusive:
 * `from` starts at local midnight and `to` ends at the last ms of its day.
 * Returns `args: null` and an error when the range is the wrong way round.
 */
export function buildHistoryQueryArgs(filters: HistoryFilters): {
  args: HistoryQueryArgs | null;
  rangeError?: string;
} {
  const args: HistoryQueryArgs = {};

  const fromDay = parseDayInput(filters.from);
  if (fromDay !== null) {
    args.from = fromDay;
  }

  const toDay = parseDayInput(filters.to);
  if (toDay !== null) {
    const nextDay = new Date(toDay);
    nextDay.setDate(nextDay.getDate() + 1);
    args.to = nextDay.getTime() - 1;
  }

  if (filters.category !== "") {
    args.category = filters.category;
  }

  if (args.from !== undefined && args.to !== undefined && args.from > args.to) {
    return { args: null, rangeError: INVALID_RANGE_MESSAGE };
  }
  return { args };
}

/** True when at least one filter is set. */
export function hasActiveFilters(filters: HistoryFilters): boolean {
  return (
    filters.from !== "" ||
    filters.to !== "" ||
    filters.category !== "" ||
    filters.accountId !== "" ||
    filters.kind !== "all"
  );
}

/**
 * Leaves the «Compte» filter empty when its account is not one of `accountIds`,
 * e.g. a `?account=` link to an account that was deleted: the history then
 * shows every movement, as the dropdown says («Tots els comptes»).
 */
export function withKnownAccount(
  filters: HistoryFilters,
  accountIds: readonly Id<"assets">[],
): HistoryFilters {
  return filters.accountId === "" || accountIds.includes(filters.accountId)
    ? filters
    : { ...filters, accountId: "" };
}

/**
 * Keeps only the movements of one account (US3.5); "" keeps them all.
 * `transactions.list` has no account argument, so this runs in the client,
 * after the dates and the category, and combines with them.
 */
export function filterByAccount(
  transactions: Transaction[],
  accountId: Id<"assets"> | "",
): Transaction[] {
  return accountId === ""
    ? transactions
    : transactions.filter((transaction) => transaction.accountId === accountId);
}

/**
 * True when the movement belongs to a recurring payment (US2.6): the source
 * movement or one the app generated from it. Movements from before US2.6 have
 * no link, so they count as one-off.
 */
export function isRecurringTransaction(transaction: Transaction): boolean {
  return transaction.recurringId !== undefined;
}

/**
 * Keeps the movements of the chosen kind (US2.6). Applied on the client because
 * `transactions.list` only filters by dates and category; it keeps the order.
 */
export function filterByKind(transactions: Transaction[], kind: MovementKind): Transaction[] {
  if (kind === "all") {
    return transactions;
  }
  const wantRecurring = kind === "recurring";
  return transactions.filter(
    (transaction) => isRecurringTransaction(transaction) === wantRecurring,
  );
}

/**
 * Splits a newest-first list into one group per local calendar day,
 * keeping the order of the days and of the transactions inside each day.
 */
export function groupTransactionsByDay(transactions: Transaction[]): TransactionDay[] {
  const days: TransactionDay[] = [];
  for (const transaction of transactions) {
    const dayStartMs = startOfDay(transaction.date);
    const current = days.at(-1);
    if (current && current.dayStartMs === dayStartMs) {
      current.transactions.push(transaction);
    } else {
      days.push({ dayStartMs, transactions: [transaction] });
    }
  }
  return days;
}

/**
 * History of the signed-in user grouped by day (US2.3), filtered by dates,
 * category (backend), movement kind (US2.6, client), account (US3.5, client),
 * with transfers between accounts mixed in when «Tots» is selected (US3.6).
 * Transfers are left out of «Només recurrents» / «Només puntuals» and of a
 * category filter, like in `transferListArgs`.
 * `days` is undefined while it loads or when the range is wrong.
 */
export function useTransactionHistory(filters: HistoryFilters = EMPTY_HISTORY_FILTERS): {
  days: HistoryDay[] | undefined;
  rangeError?: string;
} {
  const { args, rangeError } = buildHistoryQueryArgs(filters);
  const transactions = useQuery(api.transactions.list, args ?? "skip");
  const includeTransfers = filters.kind === "all";
  const transferAccountId = filters.accountId === "" ? undefined : filters.accountId;
  const transfersArgs =
    args && includeTransfers ? transferListArgs(args, transferAccountId) : null;
  const transfers = useQuery(api.transfers.list, transfersArgs ?? "skip");
  const isLoading =
    transactions === undefined || (transfersArgs !== null && transfers === undefined);
  return {
    days: isLoading
      ? undefined
      : groupEntriesByDay(
          mergeHistoryEntries(
            filterByAccount(
              filterByKind(transactions, filters.kind),
              filters.accountId,
            ),
            transfers ?? [],
          ),
        ),
    rangeError,
  };
}