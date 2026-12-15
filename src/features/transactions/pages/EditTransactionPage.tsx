import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import type { RecurrenceInput } from "../../../../convex/lib/recurrenceFrequencies";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import SessionLoading from "../../auth/components/SessionLoading";
import { selectAccountOptions, type AccountOption } from "../../../lib/accountOptions";
import DeleteTransactionButton from "../components/DeleteTransactionButton";
import RecurringMovementNotice from "../components/RecurringMovementNotice";
import TransactionFormFields from "../components/TransactionFormFields";
import { useTransactionForm } from "../hooks/useTransactionForm";

/**
 * US2.2: edit one of the user's transactions, reached at /transactions/:transactionId/edit.
 * Also loads its recurrence rule (US2.5) so the switch starts with the saved values,
 * the user's accounts for the «Compte» dropdown (US3.5), and shows a link to edit
 * the recurring payment when the movement is linked (US2.6).
 */
export default function EditTransactionPage() {
  const { transactionId = "" } = useParams();
  const navigate = useNavigate();
  const transaction = useQuery(api.transactions.get, { transactionId });
  const recurrence = useQuery(api.recurring.forTransaction, { transactionId });
  const netWorth = useQuery(api.netWorth.list);

  if (transaction === undefined || recurrence === undefined || netWorth === undefined) {
    return <SessionLoading />;
  }

  if (transaction === null) {
    return (
      <EditLayout>
        <FormAlert
          title="No s'ha trobat aquest moviment"
          description="Potser s'ha eliminat o l'enllaç no és correcte."
        />
      </EditLayout>
    );
  }

  return (
    <EditLayout>
      {/* Navigates from here: deleting unmounts the form as soon as `get` returns null. */}
      <EditTransactionForm
        transaction={transaction}
        recurrence={recurrence}
        accounts={selectAccountOptions(netWorth.assets, transaction.accountId)}
        onDeleted={() => navigate("/", { replace: true })}
      />
    </EditLayout>
  );
}

function EditLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to="/" className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Editar moviment</h1>
        </header>
        {children}
      </div>
    </main>
  );
}

/** Mounted only once the transaction has loaded, so the form starts filled in. */
function EditTransactionForm({
  transaction,
  recurrence,
  accounts,
  onDeleted,
}: {
  transaction: Doc<"transactions">;
  recurrence: RecurrenceInput | null;
  accounts: readonly AccountOption[];
  onDeleted: () => void;
}) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useTransactionForm(
    transaction,
    recurrence,
  );
  const { fieldErrors, alert } = errors;
  // Linked to a recurring payment but not its source: a movement the app generated.
  const isGenerated = transaction.recurringId !== undefined && recurrence === null;

  return (
    <>
      {transaction.recurringId !== undefined && (
        <RecurringMovementNotice recurringId={transaction.recurringId} />
      )}
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {alert && <FormAlert title={alert.title} description={alert.description} />}
        <TransactionFormFields
          fields={fields}
          fieldErrors={fieldErrors}
          accounts={accounts}
          disabled={isSubmitting}
          setField={setField}
          showRecurrence={!isGenerated}
        />

        <Button type="submit" loading={isSubmitting} className="mt-2">
          {isSubmitting ? "Desant…" : "Desar canvis"}
        </Button>
      </form>
      <DeleteTransactionButton transactionId={transaction._id} onDeleted={onDeleted} />
    </>
  );
}
