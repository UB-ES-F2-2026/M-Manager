import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import RecurringList from "../components/RecurringList";

/**
 * US2.6: «Moviments recurrents», at /recurring. Every recurring payment of
 * the user, grouped by state. Opened from «Veure'ls tots» of «Pròxims pagaments».
 */
export default function RecurringListPage() {
  const payments = useQuery(api.recurring.list);

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto flex max-w-md flex-col gap-6 px-5 py-8">
        <header className="flex flex-col gap-3">
          <Link to="/" className="self-start text-sm font-medium text-primary">
            ← Tornar
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Moviments recurrents</h1>
        </header>

        {payments === undefined ? (
          <p role="status" className="text-sm text-slate-500">
            Carregant els recurrents…
          </p>
        ) : (
          <RecurringList payments={payments} />
        )}
      </main>
    </div>
  );
}
