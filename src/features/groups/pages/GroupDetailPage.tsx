import { useQuery } from "convex/react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import BottomNav from "../../../components/layout/BottomNav";
import { PlusIcon } from "../../../components/ui/icons";
import { formatFullDate } from "../../../lib/dates";
import GroupBalances from "../components/GroupBalances";
import GroupExitButton from "../components/GroupExitButton";
import GroupExpenseHistory from "../components/GroupExpenseHistory";
import GroupInviteCard from "../components/GroupInviteCard";
import GroupMemberList from "../components/GroupMemberList";
import GroupPendingConfirmations from "../components/GroupPendingConfirmations";
import GroupSettleUp from "../components/GroupSettleUp";
import { newGroupExpensePath } from "../groupExpensePaths";
import { groupExitStatus } from "../groupExitStatus";

/**
 * US4.1: /groups/:groupId, the group with its invite code and members.
 * US4.2: below them, «Afegir despesa» and the expense history.
 * US4.3: between those two, «Balanços» and «Per saldar».
 * US4.4: at the end, «Tancar el grup» or «Sortir del grup». A closed group is
 * read-only: no invite code, no «Afegir despesa» and no «Per saldar».
 * US4.5: «Pagaments per confirmar» for the creditor.
 * `groups.get` returns null for a missing group and for one the user is not
 * in, so both show the same message and nobody learns that the group exists.
 */
export default function GroupDetailPage() {
  const { groupId = "" } = useParams();
  const navigate = useNavigate();
  const group = useQuery(api.groups.get, { groupId });
  const expenses = useQuery(api.groups.listExpenses, { groupId });
  const balanceSummary = useQuery(api.groups.getBalances, { groupId });
  const pendingPayments = useQuery(api.groups.listPendingConfirmations, { groupId });
  const user = useQuery(api.users.currentUser);

  const isOpen = group?.closedAt === null;
  const exitAction = group?.myRole === "owner" ? "close" : "leave";
  const exitStatus = groupExitStatus(exitAction, balanceSummary?.balances, user?._id);

  function handleExitDone() {
    // After closing, the Admin stays here and Convex refreshes the page as closed.
    if (exitAction === "leave") {
      navigate("/groups", { replace: true });
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-8 pb-28">
        <Link to="/groups" className="self-start text-sm font-medium text-primary">
          ← Tornar
        </Link>

        {group === undefined ? (
          <p role="status" className="text-sm text-slate-500">
            Carregant el grup…
          </p>
        ) : group === null ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
            No s'ha trobat el grup.
          </p>
        ) : (
          <>
            <header className="flex flex-col gap-1">
              <h1 className="text-2xl font-bold break-words text-slate-900">{group.name}</h1>
              {group.description !== "" && (
                <p className="text-sm break-words text-slate-500">{group.description}</p>
              )}
            </header>
            {group.closedAt !== null && (
              <p className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                Grup tancat el {formatFullDate(group.closedAt)}
              </p>
            )}
            {isOpen && <GroupInviteCard code={group.code} />}
            <GroupMemberList members={group.members} />
            {isOpen && (
              <Link
                to={newGroupExpensePath(group._id)}
                className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white"
              >
                <PlusIcon className="size-5" />
                Afegir despesa
              </Link>
            )}
            <GroupPendingConfirmations payments={pendingPayments} />
            <GroupBalances summary={balanceSummary} />
            {isOpen && <GroupSettleUp groupId={group._id} summary={balanceSummary} />}
            <GroupExpenseHistory expenses={expenses} />
            {(isOpen || exitAction === "leave") && (
              <GroupExitButton
                groupId={group._id}
                action={exitAction}
                disabled={exitStatus.disabled}
                reason={exitStatus.reason}
                onDone={handleExitDone}
              />
            )}
          </>
        )}
      </main>
      <BottomNav />
    </div>
  );
}
