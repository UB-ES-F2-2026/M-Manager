import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import BottomNav from "../../../components/layout/BottomNav";
import { PlusIcon } from "../../../components/ui/icons";
import GroupList from "../components/GroupList";

/**
 * US4.1: /groups, the groups of the signed-in user plus the ways to create or join one.
 * US4.4: closed groups go below, under «Grups tancats».
 */
export default function GroupsPage() {
  const groups = useQuery(api.groups.listMine);
  const openGroups = groups?.filter((group) => group.closedAt === null) ?? [];
  const closedGroups = groups?.filter((group) => group.closedAt !== null) ?? [];

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-8 pb-28">
        <h1 className="text-2xl font-bold text-slate-900">Grups</h1>

        <div className="flex flex-col items-center gap-3">
          <Link
            to="/groups/new"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white"
          >
            <PlusIcon className="size-5" />
            Crear un grup
          </Link>
          <Link to="/groups/join" className="text-sm font-medium text-primary">
            Tinc un codi
          </Link>
        </div>

        {groups === undefined ? (
          <p role="status" className="text-sm text-slate-500">
            Carregant els grups…
          </p>
        ) : (
          <>
            {/* With only closed groups, «Encara no tens grups.» would not be true. */}
            {(openGroups.length > 0 || closedGroups.length === 0) && (
              <GroupList groups={openGroups} />
            )}
            {closedGroups.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-slate-900">Grups tancats</h2>
                <GroupList groups={closedGroups} />
              </section>
            )}
          </>
        )}
      </main>
      <BottomNav />
    </div>
  );
}
