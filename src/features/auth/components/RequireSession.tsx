import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useSessionStatus } from "../hooks/useSessionStatus";
import { loginStateFor } from "../redirectAfterAuth";
import SessionLoading from "./SessionLoading";

/**
 * Shows its content only with an open session; otherwise sends the visitor to
 * /login, remembering this page so they come back to it after signing in
 * (unless they closed the session themselves, see `loginStateFor`).
 */
export default function RequireSession({ children }: { children: ReactNode }) {
  const status = useSessionStatus();
  const location = useLocation();

  if (status === "loading") {
    return <SessionLoading />;
  }
  if (status === "signedOut") {
    return <Navigate to="/login" replace state={loginStateFor(location)} />;
  }
  return children;
}
