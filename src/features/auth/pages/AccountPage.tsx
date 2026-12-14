import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import BottomNav from "../../../components/layout/BottomNav";
import ChangePasswordForm from "../components/ChangePasswordForm";
import DangerZone from "../components/DangerZone";
import ProfileForm from "../components/ProfileForm";
import SessionLoading from "../components/SessionLoading";
import SignOutButton from "../components/SignOutButton";

/**
 * US1.3: «El meu compte», at /account. Opened from the initials on the home
 * screen. «Zona de perill» (delete the account) goes last.
 */
export default function AccountPage() {
  const user = useQuery(api.users.currentUser);

  if (!user) {
    return <SessionLoading />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-8 pb-28">
        <Link to="/" className="self-start text-sm font-medium text-primary">
          ← Tornar
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">El meu compte</h1>
        <ProfileForm name={user.name} email={user.email} />
        <ChangePasswordForm />
        <SignOutButton />
        <DangerZone />
      </main>
      <BottomNav />
    </div>
  );
}
