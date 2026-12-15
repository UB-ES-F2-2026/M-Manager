import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import { selectAccountOptions, type AccountOption } from "../../../lib/accountOptions";
import { formatMoney } from "../../../lib/money";
import SessionLoading from "../../auth/components/SessionLoading";
import RecurringFormFields from "../components/RecurringFormFields";
import RecurringStatusActions from "../components/RecurringStatusActions";
import RecurringStatusBadge from "../components/RecurringStatusBadge";
import { useRecurringForm, type RecurringRule } from "../hooks/useRecurringForm";
import { RECURRING_LIST_PATH } from "../recurringEditPath";
import { recurrenceSummary, STATUS_NOTES } from "../recurringStatusTexts";

const TYPE_LABELS = { expense: "Despesa", income: "Ingrés" } as const;

/**
 * US2.6: «Editar el recurrent», at /recurring/:recurringId/edit. Changes only
 * affect the movements generated from now on. A finished payment is read-only.
 * Also loads the user's accounts for the «Compte» dropdown (US3.5).
 */
export default function EditRecurringPage() {
  const { recurringId = "" } = useParams();
  const navigate = useNavigate();
  const rule = useQuery(api.recurring.get, { recurringId });
  const netWorth = useQuery(api.netWorth.list);

  if (rule === undefined || netWorth === undefined) {
    return <SessionLoading />;
  }

  if (rule === null) {
    return (
      <EditRecurringLayout>
        <FormAlert
          title="No s'ha trobat aquest recurrent"
          description="Potser s'ha eliminat o l'enllaç no és correcte."
        />
      </EditRecurringLayout>
    );
  }

  return (
    <EditRecurringLayout>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <RecurringStatusBadge status={rule.status} />
          <span className="truncate text-sm text-slate-500">
            {TYPE_LABELS[rule.type]} · {rule.concept}
          </span>
        </div>
        <p
          className={`rounded-xl px-4 py-3 text-sm ${
            rule.status === "active" ? "bg-primary-soft text-primary" : "bg-slate-100 text-slate-600"
          }`}
        >
          {STATUS_NOTES[rule.status]}
        </p>
      </div>

      {rule.status === "finished" ? (
        <p className="text-sm text-slate-900">
          {formatMoney(rule.amountCents)} · {recurrenceSummary(rule)}
        </p>
      ) : (
        // Keyed by id so the form starts again if the URL changes to another payment.
        <EditRecurringForm
          key={rule._id}
          rule={rule}
          status={rule.status}
          accounts={selectAccountOptions(netWorth.assets, rule.accountId)}
          onSaved={() => navigate(RECURRING_LIST_PATH, { replace: true })}
        />
      )}
    </EditRecurringLayout>
  );
}

function EditRecurringLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to={RECURRING_LIST_PATH} className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Editar el recurrent</h1>
        </header>
        {children}
      </div>
    </main>
  );
}

/** Mounted only once the payment and the accounts have loaded, so the form starts filled in. */
function EditRecurringForm({
  rule,
  status,
  accounts,
  onSaved,
}: {
  rule: RecurringRule;
  status: "active" | "paused";
  accounts: readonly AccountOption[];
  onSaved: () => void;
}) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useRecurringForm(
    rule,
    accounts,
    onSaved,
  );
  const { fieldErrors, alert } = errors;

  return (
    <>
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {alert && <FormAlert title={alert.title} description={alert.description} />}
        <RecurringFormFields
          fields={fields}
          fieldErrors={fieldErrors}
          accounts={accounts}
          disabled={isSubmitting}
          setField={setField}
        />
        <Button type="submit" loading={isSubmitting} className="mt-2">
          {isSubmitting ? "Desant…" : "Desar canvis"}
        </Button>
      </form>
      <RecurringStatusActions recurringId={rule._id} concept={rule.concept} status={status} />
    </>
  );
}
