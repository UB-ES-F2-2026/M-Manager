import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { HistoryQueryArgs, Transaction } from "./hooks/useTransactionHistory";

/** A transfer as `api.transfers.list` returns it, with both account names (US3.6). */
export type HistoryTransfer = FunctionReturnType<typeof api.transfers.list>[number];

/** One row of the history: a movement (US2.3) or a transfer between accounts (US3.6). */
export type HistoryEntry =
  | { kind: "transaction"; transaction: Transaction }
  | { kind: "transfer"; transfer: HistoryTransfer };

/** Entries of one calendar day, newest first. */
export type HistoryDay = {
  /** Local midnight of the day, in ms. */
  dayStartMs: number;
  entries: HistoryEntry[];
};

function entryDoc(entry: HistoryEntry): { date: number; _creationTime: number } {
  return entry.kind === "transaction" ? entry.transaction : entry.transfer;
}

/**
 * Arguments of `api.transfers.list` for the history filters, or null to leave
 * transfers out: they have no category, so with a category filter none shows.
 * With `accountId` a transfer shows in both of its accounts (US3.6 · AC3).
 */
export function transferListArgs(
  args: HistoryQueryArgs,
  accountId?: Id<"assets">,
): { from?: number; to?: number; accountId?: Id<"assets"> } | null {
  if (args.category !== undefined) {
    return null;
  }
  return {
    ...(args.from === undefined ? {} : { from: args.from }),
    ...(args.to === undefined ? {} : { to: args.to }),
    ...(accountId === undefined ? {} : { accountId }),
  };
}

/**
 * Movements and transfers in one list, newest first. Entries with the same
 * date keep the one added last on top.
 */
export function mergeHistoryEntries(
  transactions: readonly Transaction[],
  transfers: readonly HistoryTransfer[],
): HistoryEntry[] {
  const entries: HistoryEntry[] = [
    ...transactions.map((transaction) => ({ kind: "transaction" as const, transaction })),
    ...transfers.map((transfer) => ({ kind: "transfer" as const, transfer })),
  ];
  return entries.sort((a, b) => {
    const docA = entryDoc(a);
    const docB = entryDoc(b);
    return docB.date - docA.date || docB._creationTime - docA._creationTime;
  });
}

function startOfDay(timestampMs: number): number {
  const date = new Date(timestampMs);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Splits a newest-first list of entries into one group per local calendar day. */
export function groupEntriesByDay(entries: readonly HistoryEntry[]): HistoryDay[] {
  const days: HistoryDay[] = [];
  for (const entry of entries) {
    const dayStartMs = startOfDay(entryDoc(entry).date);
    const current = days.at(-1);
    if (current && current.dayStartMs === dayStartMs) {
      current.entries.push(entry);
    } else {
      days.push({ dayStartMs, entries: [entry] });
    }
  }
  return days;
}
