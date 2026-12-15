import { Link } from "react-router-dom";
import type { Id } from "../../../../convex/_generated/dataModel";
import { PlusIcon } from "../../../components/ui/icons";
import { groupRecurringByStatus, type RecurringPayment } from "../groupRecurringByStatus";
import RecurringListItem from "./RecurringListItem";

type RecurringListProps = {
  payments: RecurringPayment[];
  /** Label of each account (US3.5), to show which one a payment uses. */
  accountLabels: ReadonlyMap<Id<"assets">, string>;
};

/**
 * Content of «Moviments recurrents» (US2.6): the payments grouped into
 * «Actius», «Pausats» and «Finalitzats», or the empty state with a link to
 * the new movement form, where «Moviment recurrent» can be switched on.
 */
export default function RecurringList({ payments, accountLabels }: RecurringListProps) {
  if (payments.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-8 text-center">
        <p className="text-sm text-slate-500">Encara no tens moviments recurrents.</p>
        <Link
          to="/transactions/new"
          className="flex items-center gap-1 text-sm font-medium text-primary"
        >
          <PlusIcon className="size-4" />
          Afegir moviment
        </Link>
      </div>
    );
  }

  return groupRecurringByStatus(payments).map((group) => (
    <section key={group.status} aria-label={group.title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-slate-500">{group.title}</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {group.payments.map((payment) => (
          <RecurringListItem
            key={payment._id}
            payment={payment}
            accountLabel={payment.accountId && accountLabels.get(payment.accountId)}
          />
        ))}
      </ul>
    </section>
  ));
}
