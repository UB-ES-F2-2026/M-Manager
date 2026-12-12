import { useId } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import type { AccountOption } from "../accountOptions";

type AccountFieldProps = {
  value: Id<"assets"> | "";
  accounts: readonly AccountOption[];
  onChange: (value: Id<"assets"> | "") => void;
  error?: string;
  disabled?: boolean;
};

/**
 * «Compte» dropdown of the transaction form (US3.5), with the same look as
 * CategoryField: «Sense compte» and the user's open accounts with their balance.
 */
export default function AccountField({
  value,
  accounts,
  onChange,
  error,
  disabled,
}: AccountFieldProps) {
  const selectId = useId();
  const messageId = `${selectId}-message`;
  const borderClasses = error ? "border-danger" : "border-slate-300 focus:border-primary";

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-900">
        Compte
      </label>
      <select
        id={selectId}
        name="accountId"
        value={value}
        onChange={(event) => onChange(event.target.value as Id<"assets"> | "")}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? messageId : undefined}
        className={`rounded-lg border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none disabled:bg-slate-100 disabled:text-slate-400 ${borderClasses}`}
      >
        <option value="">Sense compte</option>
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.label} · {formatMoney(account.balanceCents)}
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
