import { Link, type LinkProps } from "react-router-dom";

/**
 * Link with the look of a secondary (outlined) button, full width, e.g.
 * «Veure'n els moviments» on an account (US3.5).
 */
export default function SecondaryLink({ className = "", ...props }: LinkProps) {
  return (
    <Link
      className={`w-full rounded-lg border border-slate-300 px-4 py-3 text-center text-sm font-semibold text-slate-700 ${className}`}
      {...props}
    />
  );
}
