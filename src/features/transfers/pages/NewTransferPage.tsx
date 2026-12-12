import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import SessionLoading from "../../auth/components/SessionLoading";
import TransferFormFields from "../components/TransferFormFields";
import { useTransferForm } from "../hooks/useTransferForm";
import { canTransfer, selectTransferAccounts } from "../transferAccounts";

/** US3.6: move money between two of the user's own accounts. Route: /transfers/new */
export default function NewTransferPage() {
  const netWorth = useQuery(api.netWorth.list);

  if (netWorth === undefined) {
    return <SessionLoading />;
  }

  const accounts = selectTransferAccounts(netWorth.assets);

  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to="/" className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Transferir entre comptes</h1>
        </header>

        {canTransfer(accounts) ? (
          <TransferForm accounts={accounts} />
        ) : (
          <FormAlert
            title="Necessites almenys dos comptes"
            description="Afegeix un compte bancari o l'efectiu des de l'inici per poder fer transferències."
          />
        )}
      </div>
    </main>
  );
}

/** Mounted once the accounts have loaded, so the dropdowns start with them. */
function TransferForm({ accounts }: { accounts: Doc<"assets">[] }) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useTransferForm(accounts);
  const { fieldErrors, alert } = errors;

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      {alert && <FormAlert title={alert.title} description={alert.description} />}
      <TransferFormFields
        fields={fields}
        fieldErrors={fieldErrors}
        accounts={accounts}
        disabled={isSubmitting}
        setField={setField}
      />

      <Button type="submit" loading={isSubmitting} className="mt-2">
        {isSubmitting ? "Desant…" : "Desar transferència"}
      </Button>
    </form>
  );
}
