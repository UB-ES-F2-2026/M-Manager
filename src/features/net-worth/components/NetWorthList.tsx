import { Link } from "react-router-dom";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { initialsFromLabel } from "../../../lib/initialsFromLabel";
import { formatMoney } from "../../../lib/money";
import { ASSET_TYPE_LABELS } from "../assetTypeLabels";
import { netWorthEditPath } from "../netWorthEditPath";
import DebtProgressBar from "./DebtProgressBar";

type NetWorthListProps = {
  assets: Doc<"assets">[];
  /** Pending debts, each with what has been paid so far (US3.4). */
  debts: (Doc<"debts"> & { paidCents: number })[];
};

const DUE_DATE = new Intl.DateTimeFormat("ca-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const LIST_CLASSES =
  "divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white";
const ROW_CLASSES =
  "flex items-center gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none";

/**
 * Home list of the signed-in user's assets and debts (US3.2). Closed accounts are
 * left out (US3.5). Each pending debt shows what is still owed and a bar of how
 * much has been paid (US3.4). Paid-off debts are listed separately on the home
 * screen via `PaidOffDebtList`.
 */
export default function NetWorthList({ assets: allAssets, debts }: NetWorthListProps) {
  const assets = allAssets.filter((asset) => asset.closedAt === undefined);
  if (assets.length === 0 && debts.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
        Encara no tens actius ni deutes.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {assets.length > 0 && (
        <ul className={LIST_CLASSES}>
          {assets.map((asset) => (
            <li key={asset._id}>
              <Link to={netWorthEditPath("asset", asset._id)} className={ROW_CLASSES}>
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
                >
                  {initialsFromLabel(asset.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{asset.name}</p>
                  <p className="text-xs text-slate-500">{ASSET_TYPE_LABELS[asset.type]}</p>
                </div>
                <p className="font-semibold text-slate-900">{formatMoney(asset.amountCents)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {debts.length > 0 && (
        <ul className={LIST_CLASSES}>
          {debts.map((debt) => (
            <li key={debt._id}>
              <Link to={netWorthEditPath("debt", debt._id)} className={ROW_CLASSES}>
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600"
                >
                  {initialsFromLabel(debt.concept)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div>
                    <p className="font-medium text-slate-900">{debt.concept}</p>
                    <p className="text-xs text-slate-500">
                      Venciment · {DUE_DATE.format(debt.dueDate)}
                    </p>
                  </div>
                  <DebtProgressBar
                    concept={debt.concept}
                    amountCents={debt.amountCents}
                    paidCents={debt.paidCents}
                  />
                </div>
                <p className="self-start text-right text-xs text-slate-500">
                  Pendent:{" "}
                  <span className="block text-base font-semibold text-danger">
                    {formatMoney(debt.amountCents)}
                  </span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}