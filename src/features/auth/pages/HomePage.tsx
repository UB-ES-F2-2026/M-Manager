import { useQuery } from "convex/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import BottomNav from "../../../components/layout/BottomNav";
import { PlusIcon, TransferIcon } from "../../../components/ui/icons";
import HomeBudgetSummary from "../../budgets/components/HomeBudgetSummary";
import NetWorthList from "../../net-worth/components/NetWorthList";
import PaidOffDebtList from "../../net-worth/components/PaidOffDebtList";
import NetWorthSummaryCard from "../../net-worth/components/NetWorthSummaryCard";
import { formatMonthLabel, getMonthBounds } from "../../transactions/monthBounds";
import UpcomingPaymentsList from "../../transactions/components/UpcomingPaymentsList";
import { RECURRING_LIST_PATH } from "../../transactions/recurringEditPath";
import { selectRecentTransactions } from "../../transactions/selectRecentTransactions";
import { getUpcomingRange } from "../../transactions/upcomingPayments";
import { selectAccountOptions } from "../../../lib/accountOptions";
import { canTransfer } from "../../transfers/transferAccounts";
import HomeHeader from "../components/HomeHeader";
import HomeSection from "../components/HomeSection";
import MonthlySavingsCard from "../components/MonthlySavingsCard";
import SessionLoading from "../components/SessionLoading";
import TransactionList from "../components/TransactionList";

/**
 * Main screen. Net worth and liquidity (US3.3), monthly savings (US2.4),
 * upcoming recurring payments (US2.5), recent movements (US2.3),
 * assets / debts (US3.2) and budgets (US3.1) come from Convex.
 */
export default function HomePage() {
  const user = useQuery(api.users.currentUser);
  const transactions = useQuery(api.transactions.list, {});
  const netWorth = useQuery(api.netWorth.list);
  const paidOffDebts = useQuery(api.netWorth.listPaidOff);
  const netWorthSummary = useQuery(api.netWorth.summary);
  const [now] = useState(() => Date.now());
  const monthBounds = getMonthBounds(now);
  const savings = useQuery(api.transactions.monthlySavings, monthBounds);
  const upcomingPayments = useQuery(api.recurring.upcomingPayments, getUpcomingRange(now));
  const budgets = useQuery(api.budgets.list, monthBounds);

  if (!user) {
    return <SessionLoading />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-8 pb-28">
        <HomeHeader name={user.name} />
        <NetWorthSummaryCard summary={netWorthSummary} />
        {savings === undefined ? (
          <section className="flex flex-col gap-1 rounded-2xl border border-slate-200 bg-white px-5 py-4">
            <h2 className="text-sm text-slate-500">Estalvi del mes</h2>
            <p className="text-2xl font-bold text-slate-400">Carregant…</p>
            <p className="text-xs text-slate-500">{formatMonthLabel(now)}</p>
          </section>
        ) : (
          <MonthlySavingsCard
            savingsCents={savings.savingsCents}
            monthLabel={formatMonthLabel(now)}
          />
        )}
        <HomeSection
          title="Pròxims pagaments"
          action={{ label: "Veure'ls tots", to: RECURRING_LIST_PATH }}
        >
          <UpcomingPaymentsList payments={upcomingPayments} nowMs={now} />
        </HomeSection>
        <Link
          to="/transactions/new"
          className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white"
        >
          <PlusIcon className="size-5" />
          Afegir moviment
        </Link>
        {netWorth !== undefined && canTransfer(selectAccountOptions(netWorth.assets)) && (
          // US3.6: only with at least two accounts to move money between.
          <Link
            to="/transfers/new"
            className="-mt-3 flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-sm font-medium text-primary"
          >
            <TransferIcon className="size-4" />
            Transferir entre comptes
          </Link>
        )}
        <HomeSection title="Actius i deutes">
          {netWorth === undefined ? (
            <p className="rounded-2xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
              Carregant…
            </p>
          ) : (
            <NetWorthList assets={netWorth.assets} debts={netWorth.debts} />
          )}
        </HomeSection>
        <Link
          to="/net-worth/new"
          className="-mt-3 flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-sm font-medium text-primary"
        >
          <PlusIcon className="size-4" />
          Afegir un actiu o un deute
        </Link>
        {paidOffDebts !== undefined && paidOffDebts.length > 0 && (
          // US3.4 AC4: paid-off debts leave «Actius i deutes» but can still be looked up.
          <HomeSection title="Deutes liquidats">
            <PaidOffDebtList debts={paidOffDebts} />
          </HomeSection>
        )}
        <HomeSection title="Pressupostos" action={{ label: "Veure'ls tots", to: "/budgets" }}>
          <HomeBudgetSummary budgets={budgets} />
        </HomeSection>
        <HomeSection
          title="Últims moviments"
          action={{ label: "Veure'ls tots", to: "/transactions" }}
        >
          {transactions === undefined ? (
            <p className="rounded-2xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
              Carregant…
            </p>
          ) : (
            <TransactionList
              transactions={selectRecentTransactions(transactions)}
              nowMs={now}
            />
          )}
        </HomeSection>
      </main>
      <BottomNav />
    </div>
  );
}
