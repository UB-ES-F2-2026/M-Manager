import { useId } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import TextField from "../../../components/ui/TextField";
import {
  TRANSACTION_CATEGORIES,
  type TransactionCategory,
} from "../../../../convex/lib/transactionCategories";
import type { AccountOption } from "../../../lib/accountOptions";
import { CATEGORY_LABELS } from "../categoryLabels";
import {
  hasActiveFilters,
  MOVEMENT_KIND_OPTIONS,
  type HistoryFilters,
  type MovementKind,
} from "../hooks/useTransactionHistory";

type HistoryFilterBarProps = {
  filters: HistoryFilters;
  /** Choices of the «Compte» filter (US3.5). Without accounts it is not shown. */
  accounts: readonly AccountOption[];
  onChange: (filters: HistoryFilters) => void;
  onClear: () => void;
  /** Shown under "Fins a" when the dates are the wrong way round. */
  rangeError?: string;
};

/**
 * Filters of the history: date range and category (US2.3), «Tipus de moviment»
 * (US2.6) and account (US3.5). They all combine.
 */
export default function HistoryFilterBar({
  filters,
  accounts,
  onChange,
  onClear,
  rangeError,
}: HistoryFilterBarProps) {
  const categoryId = useId();
  const accountId = useId();
  const kindId = useId();

  return (
    <section
      aria-label="Filtres"
      className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Des de"
          name="from"
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(event) => onChange({ ...filters, from: event.target.value })}
        />
        <TextField
          label="Fins a"
          name="to"
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(event) => onChange({ ...filters, to: event.target.value })}
          error={rangeError}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={categoryId} className="text-sm font-medium text-slate-900">
          Categoria
        </label>
        <select
          id={categoryId}
          name="category"
          value={filters.category}
          onChange={(event) =>
            onChange({ ...filters, category: event.target.value as TransactionCategory | "" })
          }
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-primary"
        >
          <option value="">Totes les categories</option>
          {TRANSACTION_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </div>

      {accounts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={accountId} className="text-sm font-medium text-slate-900">
            Compte
          </label>
          <select
            id={accountId}
            name="accountId"
            value={filters.accountId}
            onChange={(event) =>
              onChange({ ...filters, accountId: event.target.value as Id<"assets"> | "" })
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-primary"
          >
            <option value="">Tots els comptes</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={kindId} className="text-sm font-medium text-slate-900">
          Tipus de moviment
        </label>
        <select
          id={kindId}
          name="kind"
          value={filters.kind}
          onChange={(event) => onChange({ ...filters, kind: event.target.value as MovementKind })}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-primary"
        >
          {MOVEMENT_KIND_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {hasActiveFilters(filters) && (
        <button
          type="button"
          onClick={onClear}
          className="self-start text-sm font-medium text-primary"
        >
          Esborrar els filtres
        </button>
      )}
    </section>
  );
}