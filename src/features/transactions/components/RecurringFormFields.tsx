import AccountField from "../../../components/ui/AccountField";
import TextField from "../../../components/ui/TextField";
import type { AccountOption } from "../../../lib/accountOptions";
import type { RecurringFieldErrors, RecurringFields } from "../hooks/useRecurringForm";
import CategoryField from "./CategoryField";
import { FrequencyField } from "./RecurrenceFields";

type RecurringFormFieldsProps = {
  fields: RecurringFields;
  fieldErrors: RecurringFieldErrors;
  /** Choices of «Compte» (US3.5). */
  accounts: readonly AccountOption[];
  disabled: boolean;
  setField: <K extends keyof RecurringFields>(name: K, value: RecurringFields[K]) => void;
};

/**
 * What can be changed in a recurring payment (US2.6): amount, concept, account,
 * category, frequency and payment day. Same inputs as the transaction form.
 */
export default function RecurringFormFields({
  fields,
  fieldErrors,
  accounts,
  disabled,
  setField,
}: RecurringFormFieldsProps) {
  return (
    <>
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
        label="Concepte"
        name="concept"
        autoComplete="off"
        value={fields.concept}
        onChange={(event) => setField("concept", event.target.value)}
        error={fieldErrors.concept}
        disabled={disabled}
      />
      <AccountField
        accounts={accounts}
        value={fields.accountId}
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
      <FrequencyField
        value={fields.frequency}
        onChange={(frequency) => setField("frequency", frequency)}
        disabled={disabled}
      />
      <TextField
        label="Dia de cobrament/pagament"
        name="dayOfMonth"
        type="number"
        inputMode="numeric"
        min={1}
        max={28}
        step={1}
        autoComplete="off"
        value={fields.dayOfMonth}
        onChange={(event) => setField("dayOfMonth", event.target.value)}
        error={fieldErrors.dayOfMonth}
        disabled={disabled}
      />
    </>
  );
}
