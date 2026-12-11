import { useId } from "react";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import TextField from "../../../components/ui/TextField";
import { formatMoney } from "../../../lib/money";
import type { TransferFieldErrors, TransferFields } from "../hooks/useTransferForm";

type TransferFormFieldsProps = {
  fields: TransferFields;
  fieldErrors: TransferFieldErrors;
  accounts: readonly Doc<"assets">[];
  disabled: boolean;
  setField: <K extends keyof TransferFields>(name: K, value: TransferFields[K]) => void;
};

/** «Des de», «Cap a», amount, date and optional concept of a transfer (US3.6). */
export default function TransferFormFields({
  fields,
  fieldErrors,
  accounts,
  disabled,
  setField,
}: TransferFormFieldsProps) {
  return (
    <>
      <AccountField
        label="Des de"
        name="fromAccountId"
        value={fields.fromAccountId}
        accounts={accounts}
        onChange={(accountId) => setField("fromAccountId", accountId)}
        error={fieldErrors.fromAccountId}
        disabled={disabled}
      />
      <AccountField
        label="Cap a"
        name="toAccountId"
        value={fields.toAccountId}
        accounts={accounts}
        onChange={(accountId) => setField("toAccountId", accountId)}
        error={fieldErrors.toAccountId}
        disabled={disabled}
      />
      <TextField
        label="Import"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        value={fields.amount}
        onChange={(event) => setField("amount", event.target.value)}
        error={fieldErrors.amount}
        trailing={<span className="pr-3 text-sm text-slate-500">€</span>}
        disabled={disabled}
      />
      <TextField
        label="Data"
        name="date"
        type="date"
        value={fields.date}
        onChange={(event) => setField("date", event.target.value)}
        error={fieldErrors.date}
        disabled={disabled}
      />
      <TextField
        label="Concepte (opcional)"
        name="concept"
        autoComplete="off"
        placeholder="Transferència"
        value={fields.concept}
        onChange={(event) => setField("concept", event.target.value)}
        error={fieldErrors.concept}
        disabled={disabled}
      />
    </>
  );
}

/** Account dropdown with the same look as CategoryField; each option shows its balance. */
function AccountField({
  label,
  name,
  value,
  accounts,
  onChange,
  error,
  disabled,
}: {
  label: string;
  name: string;
  value: Id<"assets"> | "";
  accounts: readonly Doc<"assets">[];
  onChange: (value: Id<"assets"> | "") => void;
  error?: string;
  disabled: boolean;
}) {
  const selectId = useId();
  const messageId = `${selectId}-message`;
  const borderClasses = error ? "border-danger" : "border-slate-300 focus:border-primary";

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-900">
        {label}
      </label>
      <select
        id={selectId}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value as Id<"assets"> | "")}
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
