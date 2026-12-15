import { Navigate, Route, Routes } from "react-router-dom";
import RedirectIfSignedIn from "./features/auth/components/RedirectIfSignedIn";
import RequireSession from "./features/auth/components/RequireSession";
import AccountPage from "./features/auth/pages/AccountPage";
import HomePage from "./features/auth/pages/HomePage";
import LoginPage from "./features/auth/pages/LoginPage";
import RegisterPage from "./features/auth/pages/RegisterPage";
import EditBudgetPage from "./features/budgets/pages/EditBudgetPage";
import NewBudgetPage from "./features/budgets/pages/NewBudgetPage";
import GroupDetailPage from "./features/groups/pages/GroupDetailPage";
import GroupsPage from "./features/groups/pages/GroupsPage";
import JoinGroupPage from "./features/groups/pages/JoinGroupPage";
import NewGroupExpensePage from "./features/groups/pages/NewGroupExpensePage";
import NewGroupPage from "./features/groups/pages/NewGroupPage";
import DebtPaymentPage from "./features/net-worth/pages/DebtPaymentPage";
import EditNetWorthItemPage from "./features/net-worth/pages/EditNetWorthItemPage";
import NewNetWorthItemPage from "./features/net-worth/pages/NewNetWorthItemPage";
import BudgetsPage from "./features/budgets/pages/BudgetsPage";
import EditRecurringPage from "./features/transactions/pages/EditRecurringPage";
import EditTransactionPage from "./features/transactions/pages/EditTransactionPage";
import NewTransactionPage from "./features/transactions/pages/NewTransactionPage";
import RecurringListPage from "./features/transactions/pages/RecurringListPage";
import TransactionHistoryPage from "./features/transactions/pages/TransactionHistoryPage";
import EditTransferPage from "./features/transfers/pages/EditTransferPage";
import NewTransferPage from "./features/transfers/pages/NewTransferPage";

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <RequireSession>
            <HomePage />
          </RequireSession>
        }
      />
      <Route
        path="/account"
        element={
          <RequireSession>
            <AccountPage />
          </RequireSession>
        }
      />
      <Route
        path="/login"
        element={
          <RedirectIfSignedIn>
            <LoginPage />
          </RedirectIfSignedIn>
        }
      />
      <Route
        path="/register"
        element={
          <RedirectIfSignedIn>
            <RegisterPage />
          </RedirectIfSignedIn>
        }
      />
      <Route
        path="/transactions"
        element={
          <RequireSession>
            <TransactionHistoryPage />
          </RequireSession>
        }
      />
      <Route
        path="/transactions/new"
        element={
          <RequireSession>
            <NewTransactionPage />
          </RequireSession>
        }
      />
      <Route
        path="/transactions/:transactionId/edit"
        element={
          <RequireSession>
            <EditTransactionPage />
          </RequireSession>
        }
      />
      <Route
        path="/recurring"
        element={
          <RequireSession>
            <RecurringListPage />
          </RequireSession>
        }
      />
      <Route
        path="/recurring/:recurringId/edit"
        element={
          <RequireSession>
            <EditRecurringPage />
          </RequireSession>
        }
      />
      <Route
        path="/budgets"
        element={
          <RequireSession>
            <BudgetsPage />
          </RequireSession>
        }
      />
      <Route
        path="/groups"
        element={
          <RequireSession>
            <GroupsPage />
          </RequireSession>
        }
      />
      <Route
        path="/groups/new"
        element={
          <RequireSession>
            <NewGroupPage />
          </RequireSession>
        }
      />
      <Route
        path="/groups/join"
        element={
          <RequireSession>
            <JoinGroupPage />
          </RequireSession>
        }
      />
      <Route
        path="/groups/:groupId"
        element={
          <RequireSession>
            <GroupDetailPage />
          </RequireSession>
        }
      />
      <Route
        path="/net-worth/new"
        element={
          <RequireSession>
            <NewNetWorthItemPage />
          </RequireSession>
        }
      />
      <Route
        path="/net-worth/assets/:itemId/edit"
        element={
          <RequireSession>
            <EditNetWorthItemPage kind="asset" />
          </RequireSession>
        }
      />
      <Route
        path="/net-worth/debts/:itemId/edit"
        element={
          <RequireSession>
            <EditNetWorthItemPage kind="debt" />
          </RequireSession>
        }
      />
      <Route
        path="/net-worth/debts/:itemId/pay"
        element={
          <RequireSession>
            <DebtPaymentPage />
          </RequireSession>
        }
      />
      <Route
        path="/budgets/new"
        element={
          <RequireSession>
            <NewBudgetPage />
          </RequireSession>
        }
      />
      <Route
        path="/budgets/:budgetId/edit"
        element={
          <RequireSession>
            <EditBudgetPage />
          </RequireSession>
        }
      />
      <Route
        path="/groups/:groupId/expenses/new"
        element={
          <RequireSession>
            <NewGroupExpensePage />
          </RequireSession>
        }
      />
      <Route
        path="/transfers/new"
        element={
          <RequireSession>
            <NewTransferPage />
          </RequireSession>
        }
      />
      <Route
        path="/transfers/:transferId/edit"
        element={
          <RequireSession>
            <EditTransferPage />
          </RequireSession>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}