import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import SecondaryLink from "../../../components/ui/SecondaryLink";
import SessionLoading from "../../auth/components/SessionLoading";
import { accountHistoryPath } from "../../transactions/accountHistoryPath";
import AccountActions from "../components/AccountActions";
import DebtPaymentsSection from "../components/DebtPaymentsSection";
import DeleteNetWorthItemButton from "../components/DeleteNetWorthItemButton";
import NetWorthFormFields from "../components/NetWorthFormFields";
import { isOpenAccount } from "../hooks/useCloseAccount";
import type { NetWorthDeleteTarget } from "../hooks/useDeleteNetWorthItem";
import { useNetWorthForm, type NetWorthItem, type NetWorthKind } from "../hooks/useNetWorthForm";

const TEXTS = {
  asset: { title: "Editar actiu", notFound: "No s'ha trobat aquest actiu" },
  debt: { title: "Editar deute", notFound: "No s'ha trobat aquest deute" },
} as const;

type EditNetWorthItemPageProps = {
  kind: NetWorthKind;
};

/**
 * US3.2 AC3: edit an asset or a debt. The id comes from the URL.
 * An account (US3.5) can also be closed and links to its movements; a closed
 * one cannot be edited any more. A debt also shows «Registrar un pagament» and
 * its payments (US3.4).
 */
export default function EditNetWorthItemPage({ kind }: EditNetWorthItemPageProps) {
  const { itemId = "" } = useParams();
  const navigate = useNavigate();
  const asset = useQuery(api.netWorth.getAsset, kind === "asset" ? { assetId: itemId } : "skip");
  const debt = useQuery(api.netWorth.getDebt, kind === "debt" ? { debtId: itemId } : "skip");
  const item: NetWorthItem | null | undefined =
    kind === "asset" ? asset && { kind, asset } : debt && { kind, debt };

  if (item === undefined) {
    return <SessionLoading />;
  }

  if (item === null) {
    return (
      <EditLayout title={TEXTS[kind].title}>
        <FormAlert
          title={TEXTS[kind].notFound}
          description="Potser s'ha eliminat o l'enllaç no és correcte."
        />
      </EditLayout>
    );
  }

  if (item.kind === "asset" && item.asset.closedAt !== undefined) {
    return (
      <EditLayout title={TEXTS[kind].title}>
        <FormAlert
          title="Aquest compte està tancat"
          description="Un compte tancat ja no es pot editar, però en pots veure els moviments."
        />
        <SecondaryLink to={accountHistoryPath(item.asset._id)}>
          Veure'n els moviments
        </SecondaryLink>
      </EditLayout>
    );
  }

  return (
    <EditLayout title={TEXTS[kind].title}>
      {kind === "debt" && debt && <DebtPaymentsSection debt={debt} />}
      {/* Navigates from here: deleting unmounts the form as soon as the query returns null. */}
      <EditNetWorthItemForm item={item} onDeleted={() => navigate("/", { replace: true })} />
    </EditLayout>
  );
}

function EditLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to="/" className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        </header>
        {children}
      </div>
    </main>
  );
}

/** Mounted only once the item has loaded, so useState starts from its values. */
function EditNetWorthItemForm({ item, onDeleted }: { item: NetWorthItem; onDeleted: () => void }) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useNetWorthForm(item);
  const { fieldErrors, alert } = errors;
  const deleteTarget: NetWorthDeleteTarget =
    item.kind === "asset"
      ? { kind: "asset", id: item.asset._id }
      : { kind: "debt", id: item.debt._id };

  return (
    <>
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {alert && <FormAlert title={alert.title} description={alert.description} />}
        <NetWorthFormFields
          fields={fields}
          fieldErrors={fieldErrors}
          disabled={isSubmitting}
          setField={setField}
          isEditing
        />

        <Button type="submit" loading={isSubmitting} className="mt-2">
          {isSubmitting ? "Desant…" : "Desar canvis"}
        </Button>
      </form>
      {item.kind === "asset" && isOpenAccount(item.asset) && (
        <AccountActions account={item.asset} onClosed={onDeleted} />
      )}
      <DeleteNetWorthItemButton target={deleteTarget} onDeleted={onDeleted} />
    </>
  );
}