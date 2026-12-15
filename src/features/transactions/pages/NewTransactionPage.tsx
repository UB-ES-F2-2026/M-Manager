import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import SessionLoading from "../../auth/components/SessionLoading";
import { lastUsedAccountId, selectAccountOptions, type AccountOption } from "../../../lib/accountOptions";
import TransactionFormFields from "../components/TransactionFormFields";
import { useTransactionForm } from "../hooks/useTransactionForm";

/**
 * US2.1: register an income or an expense. Since US3.5 the movement can come
 * from one of the user's accounts; it starts with the last account used.
 */
export default function NewTransactionPage() {
  const netWorth = useQuery(api.netWorth.list);
  const transactions = useQuery(api.transactions.list, {});

  if (netWorth === undefined || transactions === undefined) {
    return <SessionLoading />;
  }

  const accounts = selectAccountOptions(netWorth.assets);
  return (
    <NewTransactionForm
      accounts={accounts}
      defaultAccountId={lastUsedAccountId(transactions, accounts)}
    />
  );
}

/** Mounted once the accounts have loaded, so the form starts with the right account. */
function NewTransactionForm({
  accounts,
  defaultAccountId,
}: {
  accounts: readonly AccountOption[];
  defaultAccountId: Id<"assets"> | "";
}) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useTransactionForm(
    undefined,
    undefined,
    defaultAccountId,
  );
  const { fieldErrors, alert } = errors;

  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to="/" className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Nou moviment</h1>
        </header>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          {alert && <FormAlert title={alert.title} description={alert.description} />}
          <TransactionFormFields
            fields={fields}
            fieldErrors={fieldErrors}
            accounts={accounts}
            disabled={isSubmitting}
            setField={setField}
          />

          <Button type="submit" loading={isSubmitting} className="mt-2">
            {isSubmitting ? "Desant…" : "Desar moviment"}
          </Button>
        </form>
      </div>
    </main>
  );
}
