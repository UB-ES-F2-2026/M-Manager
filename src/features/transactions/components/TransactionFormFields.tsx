import TextField from "../../../components/ui/TextField";
import type { AccountOption } from "../../../lib/accountOptions";
import type { TransactionFieldErrors, TransactionFields } from "../hooks/useTransactionForm";
import AccountField from "../../../components/ui/AccountField";
import CategoryField from "./CategoryField";
import RecurrenceFields from "./RecurrenceFields";
import TransactionTypeToggle from "./TransactionTypeToggle";

type TransactionFormFieldsProps = {
  fields: TransactionFields;
  fieldErrors: TransactionFieldErrors;
  /** Choices of the «Compte» dropdown (US3.5). */
  accounts: readonly AccountOption[];
  disabled: boolean;
  setField: <K extends keyof TransactionFields>(name: K, value: TransactionFields[K]) => void;
  /**
   * False for a movement the app generated from a recurring payment (US2.6):
   * it is edited as a one-off and its payment is changed from «Editar el recurrent».
   */
  showRecurrence?: boolean;
};

/**
 * Type, amount, date, account (US3.5), category and concept inputs, and the
 * recurrence switch (US2.5), shared by the new and edit screens.
 */
export default function TransactionFormFields({
  fields,
  fieldErrors,
  accounts,
  disabled,
  setField,
  showRecurrence = true,
}: TransactionFormFieldsProps) {
  return (
    <>
      <TransactionTypeToggle
        value={fields.type}
        onChange={(type) => setField("type", type)}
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
      <AccountField
        value={fields.accountId}
        accounts={accounts}
        onChange={(accountId) => setField("accountId", accountId)}
        error={fieldErrors.accountId}
        disabled={disabled}
      />
      <CategoryField
        value={fields.category}
        onChange={(category) => setField("category", category)}
        error={fieldErrors.category}
        disabled={disabled}
      />
      <TextField
        label="Concepte"
        name="concept"
        autoComplete="off"
        placeholder="Ex. Compra al supermercat"
        value={fields.concept}
        onChange={(event) => setField("concept", event.target.value)}
        error={fieldErrors.concept}
        disabled={disabled}
      />
      {showRecurrence && (
        <RecurrenceFields
          fields={fields}
          fieldErrors={fieldErrors}
          disabled={disabled}
          setField={setField}
        />
      )}
    </>
  );
}
