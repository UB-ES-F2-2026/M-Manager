import { Link } from "react-router-dom";
import { PlusIcon } from "../../../components/ui/icons";

/**
 * «Compte d'origen» of a debt payment when the user has no open account
 * (US3.4): it explains that one is needed and links to the form to add it.
 */
export default function NoPaymentAccounts() {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium text-slate-900">Compte d'origen</p>
      <div className="flex flex-col gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3">
        <p className="text-sm text-slate-500">
          Encara no tens cap compte ni efectiu. Afegeix-ne un per poder pagar el deute.
        </p>
        <Link
          to="/net-worth/new"
          className="flex items-center gap-1 self-start text-sm font-medium text-primary"
        >
          <PlusIcon className="size-4" />
          Afegir un compte
        </Link>
      </div>
    </div>
  );
}
