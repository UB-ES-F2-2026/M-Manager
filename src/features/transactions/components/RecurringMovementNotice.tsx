import { Link } from "react-router-dom";
import { recurringEditPath } from "../recurringEditPath";

/**
 * On the edit screen of a recurring movement (US2.6): editing here changes only
 * this movement, and «Editar el recurrent» opens the recurring payment itself.
 */
export default function RecurringMovementNotice({ recurringId }: { recurringId: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary">
      <p>Aquest moviment és d'un recurrent. Si el canvies aquí, només canvia aquest moviment.</p>
      <Link to={recurringEditPath(recurringId)} className="self-start font-semibold">
        Editar el recurrent →
      </Link>
    </div>
  );
}
