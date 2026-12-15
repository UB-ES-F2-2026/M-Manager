import { useId } from "react";
import { NO_ACCOUNT, type AccountChoice, type AccountOption } from "../../lib/accountOptions";
import { formatMoney } from "../../lib/money";

type AccountFieldProps = {
  /** «Compte», «Des de», «Cap a», «Compte d'origen», «Pagat des de», «Rebut a»… */
  label?: string;
  name?: string;
  /** Usually `selectAccountOptions`: open accounts, and the closed one being edited. */
  accounts: readonly AccountOption[];
  value: AccountChoice;
  onChange: (value: AccountChoice) => void;
  /**
   * «Sense compte»: `"first"` or `"last"` puts it as a choice in that place;
   * `"none"` means an account is required, with «Tria un compte» until one is chosen.
   */
  noAccount?: "first" | "last" | "none";
  error?: string;
  disabled?: boolean;
};

/**
 * The account dropdown of every form (US3.5): each account with its balance,
 * with the same look as TextField.
 */
export default function AccountField({
  label = "Compte",
  name = "accountId",
  accounts,
  value,
  onChange,
  noAccount = "first",
  error,
  disabled,
}: AccountFieldProps) {
  const selectId = useId();
  const messageId = `${selectId}-message`;
  const borderClasses = error ? "border-danger" : "border-slate-300 focus:border-primary";
  const isPlaceholder = noAccount === "none" && value === NO_ACCOUNT;
  const noAccountOption = <option value={NO_ACCOUNT}>Sense compte</option>;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-900">
        {label}
      </label>
      <select
        id={selectId}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value as AccountChoice)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? messageId : undefined}
        className={`rounded-lg border bg-white px-3 py-2.5 text-sm outline-none disabled:bg-slate-100 disabled:text-slate-400 ${borderClasses} ${
          isPlaceholder ? "text-slate-400" : "text-slate-900"
        }`}
      >
        {noAccount === "none" && (
          <option value={NO_ACCOUNT} disabled>
            Tria un compte
          </option>
        )}
        {noAccount === "first" && noAccountOption}
        {accounts.map((account) => (
          <option key={account.id} value={account.id} className="text-slate-900">
            {account.label} · {formatMoney(account.balanceCents)}
          </option>
        ))}
        {noAccount === "last" && noAccountOption}
      </select>
      {error && (
        <p id={messageId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
