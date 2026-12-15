import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import { selectAccountOptions, type AccountOption } from "../../../lib/accountOptions";
import SessionLoading from "../../auth/components/SessionLoading";
import DeleteTransferButton from "../components/DeleteTransferButton";
import TransferFormFields from "../components/TransferFormFields";
import { useTransferForm } from "../hooks/useTransferForm";

const HISTORY_PATH = "/transactions";

/**
 * US3.6 · AC4: edit or delete one of the user's transfers, reached from the
 * history at /transfers/:transferId/edit. Both balances are recalculated.
 */
export default function EditTransferPage() {
  const { transferId = "" } = useParams();
  const navigate = useNavigate();
  const transfer = useQuery(api.transfers.get, { transferId });
  const netWorth = useQuery(api.netWorth.list);

  if (transfer === undefined || netWorth === undefined) {
    return <SessionLoading />;
  }

  if (transfer === null) {
    return (
      <EditLayout>
        <FormAlert
          title="No s'ha trobat aquesta transferència"
          description="Potser s'ha eliminat o l'enllaç no és correcte."
        />
      </EditLayout>
    );
  }

  return (
    <EditLayout>
      {/* Navigates from here: deleting unmounts the form as soon as `get` returns null. */}
      <EditTransferForm
        transfer={transfer}
        // A closed account of this transfer stays, as «{nom} (tancat)», so saving keeps it.
        accounts={selectAccountOptions(
          netWorth.assets,
          transfer.fromAccountId,
          transfer.toAccountId,
        )}
        onDeleted={() => navigate(HISTORY_PATH, { replace: true })}
      />
    </EditLayout>
  );
}

function EditLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to={HISTORY_PATH} className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Editar transferència</h1>
        </header>
        {children}
      </div>
    </main>
  );
}

/** Mounted only once the transfer has loaded, so the form starts filled in. */
function EditTransferForm({
  transfer,
  accounts,
  onDeleted,
}: {
  transfer: Doc<"transfers">;
  accounts: AccountOption[];
  onDeleted: () => void;
}) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useTransferForm(
    accounts,
    transfer,
  );
  const { fieldErrors, alert } = errors;

  return (
    <>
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
          {isSubmitting ? "Desant…" : "Desar canvis"}
        </Button>
      </form>
      <DeleteTransferButton transferId={transfer._id} onDeleted={onDeleted} />
    </>
  );
}
