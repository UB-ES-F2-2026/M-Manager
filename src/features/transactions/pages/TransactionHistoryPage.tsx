import { useQuery } from "convex/react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import BottomNav from "../../../components/layout/BottomNav";
import { TransferIcon } from "../../../components/ui/icons";
import { formatRelativeDay } from "../../../lib/dates";
import TransferHistoryItem from "../../transfers/components/TransferHistoryItem";
import { HISTORY_ACCOUNT_PARAM } from "../accountHistoryPath";
import { selectHistoryAccounts } from "../../../lib/accountOptions";
import HistoryFilterBar from "../components/HistoryFilterBar";
import TransactionHistoryItem from "../components/TransactionHistoryItem";
import {
  EMPTY_HISTORY_FILTERS,
  hasActiveFilters,
  useTransactionHistory,
  withKnownAccount,
  type HistoryFilters,
} from "../hooks/useTransactionHistory";

/**
 * US2.3: every transaction of the user, newest first, grouped by day and filterable.
 * US3.5: also by account. `?account=<id>` («Veure'n els moviments») starts the
 * history already filtered by that account.
 * US3.6: transfers between accounts show up too, and open their edit screen.
 */
export default function TransactionHistoryPage() {
  const [searchParams] = useSearchParams();
  const [requestedFilters, setFilters] = useState<HistoryFilters>(() => ({
    ...EMPTY_HISTORY_FILTERS,
    accountId: (searchParams.get(HISTORY_ACCOUNT_PARAM) ?? "") as Id<"assets"> | "",
  }));
  const netWorth = useQuery(api.netWorth.list);
  const accounts = netWorth ? selectHistoryAccounts(netWorth.assets) : [];
  const accountLabels = new Map(accounts.map((account) => [account.id, account.label]));
  // Until the accounts load, the filter from `?account=` is kept as it came.
  const filters = netWorth
    ? withKnownAccount(
        requestedFilters,
        accounts.map((account) => account.id),
      )
    : requestedFilters;
  const { days, rangeError } = useTransactionHistory(filters);
  const [now] = useState(() => Date.now());
  const isFiltered = hasActiveFilters(filters);

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-8 pb-28">
        <h1 className="text-2xl font-bold text-slate-900">Moviments</h1>

        <HistoryFilterBar
          filters={filters}
          accounts={accounts}
          onChange={setFilters}
          onClear={() => setFilters(EMPTY_HISTORY_FILTERS)}
          rangeError={rangeError}
        />

        {rangeError ? null : days === undefined ? (
          <p role="status" className="text-sm text-slate-500">
            Carregant els moviments…
          </p>
        ) : days.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <TransferIcon />
            </span>
            {isFiltered ? (
              <>
                <p className="font-medium text-slate-900">Cap moviment amb aquests filtres</p>
                <p className="text-sm text-slate-500">
                  Prova amb uns altres filtres.
                </p>
              </>
            ) : (
              <>
                <p className="font-medium text-slate-900">Encara no tens moviments</p>
                <p className="text-sm text-slate-500">
                  Quan registris un ingrés o una despesa, el veuràs aquí.
                </p>
              </>
            )}
          </div>
        ) : (
          days.map((day) => (
            <section key={day.dayStartMs} className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-slate-500">
                {formatRelativeDay(day.dayStartMs, now)}
              </h2>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {day.entries.map((entry) =>
                  entry.kind === "transfer" ? (
                    <TransferHistoryItem key={entry.transfer._id} transfer={entry.transfer} />
                  ) : (
                    <TransactionHistoryItem
                      key={entry.transaction._id}
                      transaction={entry.transaction}
                      accountLabel={
                        entry.transaction.accountId &&
                        accountLabels.get(entry.transaction.accountId)
                      }
                    />
                  ),
                )}
              </ul>
            </section>
          ))
        )}
      </main>
      <BottomNav />
    </div>
  );
}