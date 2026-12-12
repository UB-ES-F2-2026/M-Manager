import { useId } from "react";
import { NO_ACCOUNT, type AccountChoice, type AccountOption } from "../accountOptions";

type AccountFieldProps = {
  /** «Pagat des de» when settling a debt, «Rebut a» when confirming a payment (US4.5). */
  label: string;
  accounts: readonly AccountOption[];
  value: AccountChoice;
  onChange: (value: AccountChoice) => void;
  disabled?: boolean;
};

/**
 * Dropdown of the user's accounts plus «Sense compte» at the end (US4.5),
 * with the same look as PayerField.
 */
export default function AccountField({
  label,
  accounts,
  value,
  onChange,
  disabled,
}: AccountFieldProps) {
  const selectId = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-900">
        {label}
      </label>
      <select
        id={selectId}
        value={value}
        onChange={(event) => onChange(event.target.value as AccountChoice)}
        disabled={disabled}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-primary disabled:bg-slate-100 disabled:text-slate-400"
      >
        {accounts.map((account) => (
          <option key={account._id} value={account._id}>
            {account.name}
          </option>
        ))}
        <option value={NO_ACCOUNT}>Sense compte</option>
      </select>
    </div>
  );
}
