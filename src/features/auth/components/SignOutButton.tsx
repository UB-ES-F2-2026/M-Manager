import { LogoutIcon } from "../../../components/ui/icons";
import { useSignOut } from "../hooks/useSignOut";

/** «Tancar sessió» of the account screen (US1.3 AC3). */
export default function SignOutButton() {
  const { isSigningOut, error, handleSignOut } = useSignOut();

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void handleSignOut()}
        disabled={isSigningOut}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <LogoutIcon className="size-5" />
        {isSigningOut ? "Tancant la sessió…" : "Tancar sessió"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
