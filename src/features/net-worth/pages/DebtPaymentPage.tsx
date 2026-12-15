import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import AccountField from "../../../components/ui/AccountField";
import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import TextField from "../../../components/ui/TextField";
import { selectAccountOptions, type AccountOption } from "../../../lib/accountOptions";
import { formatMoney } from "../../../lib/money";
import SessionLoading from "../../auth/components/SessionLoading";
import NoPaymentAccounts from "../components/NoPaymentAccounts";
import { paysDebtOff, useDebtPaymentForm } from "../hooks/useDebtPaymentForm";
import { netWorthEditPath } from "../netWorthEditPath";

/**
 * US3.4: «Registrar un pagament», at /net-worth/debts/:itemId/pay. Pays part
 * or all of a debt from a bank account or cash, then goes back to the debt.
 */
export default function DebtPaymentPage() {
  const { itemId = "" } = useParams();
  const navigate = useNavigate();
  const debt = useQuery(api.netWorth.getDebt, { debtId: itemId });
  const netWorth = useQuery(api.netWorth.list);
  const backTo = netWorthEditPath("debt", itemId);

  if (debt === undefined || netWorth === undefined) {
    return <SessionLoading />;
  }

  if (debt === null) {
    return (
      <PaymentLayout backTo={backTo}>
        <FormAlert
          title="No s'ha trobat aquest deute"
          description="Potser s'ha eliminat o l'enllaç no és correcte."
        />
      </PaymentLayout>
    );
  }

  if (debt.paidOffAt !== undefined) {
    return (
      <PaymentLayout backTo={backTo}>
        <FormAlert
          title="Aquest deute ja està liquidat"
          description="Ja no queda res per pagar."
        />
      </PaymentLayout>
    );
  }

  return (
    <PaymentLayout backTo={backTo}>
      <div>
        <p className="font-medium text-slate-900">{debt.concept}</p>
        <p className="text-sm text-slate-500">Queden {formatMoney(debt.amountCents)}</p>
      </div>
      <DebtPaymentForm
        debt={debt}
        accounts={selectAccountOptions(netWorth.assets)}
        onPaid={() => navigate(backTo, { replace: true })}
      />
    </PaymentLayout>
  );
}

function PaymentLayout({ backTo, children }: { backTo: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-white px-6 py-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link to={backTo} className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Registrar un pagament</h1>
        </header>
        {children}
      </div>
    </main>
  );
}

/** Mounted once the debt and the accounts have loaded, so the form starts with them. */
function DebtPaymentForm({
  debt,
  accounts,
  onPaid,
}: {
  debt: Doc<"debts">;
  accounts: AccountOption[];
  onPaid: () => void;
}) {
  const { fields, errors, isSubmitting, setField, handleSubmit } = useDebtPaymentForm(
    debt,
    accounts,
    onPaid,
  );
  const { fieldErrors, alert } = errors;
  const hasAccounts = accounts.length > 0;

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      {alert && <FormAlert title={alert.title} description={alert.description} />}
      <TextField
        label="Import"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        value={fields.amount}
        onChange={(event) => setField("amount", event.target.value)}
        error={fieldErrors.amount}
        trailing={<span className="pr-3 text-sm text-slate-500">€</span>}
        disabled={isSubmitting}
      />
      <TextField
        label="Data"
        name="date"
        type="date"
        value={fields.date}
        onChange={(event) => setField("date", event.target.value)}
        error={fieldErrors.date}
        disabled={isSubmitting}
      />
      {hasAccounts ? (
        <AccountField
          label="Compte d'origen"
          accounts={accounts}
          noAccount="none"
          value={fields.accountId}
          onChange={(accountId) => setField("accountId", accountId)}
          error={fieldErrors.accountId}
          disabled={isSubmitting}
        />
      ) : (
        <NoPaymentAccounts />
      )}
      {hasAccounts &&
        (paysDebtOff(fields, debt.amountCents) ? (
          <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-success">
            Amb aquest pagament el deute quedarà liquidat.
          </p>
        ) : (
          <p className="text-xs text-slate-500">
            Resta l'import del deute i del compte alhora. No és un moviment: no compta a
            «Estalvi del mes» ni als pressupostos.
          </p>
        ))}
      <Button type="submit" loading={isSubmitting} disabled={!hasAccounts} className="mt-2">
        {isSubmitting ? "Registrant…" : "Registrar el pagament"}
      </Button>
    </form>
  );
}
