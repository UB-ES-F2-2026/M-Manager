import { useId } from "react";
import { Link } from "react-router-dom";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { PlusIcon } from "../../../components/ui/icons";
import { formatMoney } from "../../../lib/money";

type PaymentAccountFieldProps = {
  /** The user's bank accounts and cash (`selectPaymentAccounts`). */
  accounts: Doc<"assets">[];
  value: string;
  onChange: (accountId: string) => void;
  error?: string;
  disabled?: boolean;
};

/**
 * «Compte d'origen» of a debt payment (US3.4): each account with its balance,
 * with the same look as TextField. Without any account it explains that one
 * is needed and links to the form to add it.
 */
export default function PaymentAccountField({
  accounts,
  value,
  onChange,
  error,
  disabled,
}: PaymentAccountFieldProps) {
  const selectId = useId();
  const messageId = `${selectId}-message`;
  const borderClasses = error ? "border-danger" : "border-slate-300 focus:border-primary";

  if (accounts.length === 0) {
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

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-900">
        Compte d'origen
      </label>
      <select
        id={selectId}
        name="accountId"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? messageId : undefined}
        className={`rounded-lg border bg-white px-3 py-2.5 text-sm outline-none disabled:bg-slate-100 disabled:text-slate-400 ${borderClasses} ${
          value === "" ? "text-slate-400" : "text-slate-900"
        }`}
      >
        <option value="" disabled>
          Tria un compte
        </option>
        {accounts.map((account) => (
          <option key={account._id} value={account._id} className="text-slate-900">
            {account.name} · {formatMoney(account.amountCents)}
          </option>
        ))}
      </select>
      {error && (
        <p id={messageId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
