import AccountField from "../../../components/ui/AccountField";
import TextField from "../../../components/ui/TextField";
import type { AccountOption } from "../../../lib/accountOptions";
import type { TransferFieldErrors, TransferFields } from "../hooks/useTransferForm";

type TransferFormFieldsProps = {
  fields: TransferFields;
  fieldErrors: TransferFieldErrors;
  /** Open accounts (`selectAccountOptions`), and the closed ones of the transfer being edited. */
  accounts: readonly AccountOption[];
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
        noAccount="none"
        onChange={(accountId) => setField("fromAccountId", accountId)}
        error={fieldErrors.fromAccountId}
        disabled={disabled}
      />
      <AccountField
        label="Cap a"
        name="toAccountId"
        value={fields.toAccountId}
        accounts={accounts}
        noAccount="none"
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
