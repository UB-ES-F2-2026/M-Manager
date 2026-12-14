import { useState } from "react";
import { Link } from "react-router-dom";
import { formatLongDate } from "../../../lib/dates";
import { getGreeting } from "../../../lib/greeting";
import { initialsFromLabel } from "../../../lib/initialsFromLabel";

/** "Hola, Ana" + today's date, with the user's initials opening «El meu compte» (US1.3). */
export default function HomeHeader({ name }: { name: string }) {
  const [today] = useState(() => Date.now());

  return (
    <header className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{getGreeting(name)}</h1>
        <p className="text-sm text-slate-500">{formatLongDate(today)}</p>
      </div>
      <Link
        to="/account"
        aria-label="El meu compte"
        title="El meu compte"
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
      >
        {initialsFromLabel(name)}
      </Link>
    </header>
  );
}
