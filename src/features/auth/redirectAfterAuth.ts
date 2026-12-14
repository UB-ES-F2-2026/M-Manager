/**
 * Router state that RequireSession leaves when it sends a visitor to /login,
 * so after signing in (or signing up) they land on the page they asked for,
 * e.g. an invite link /groups/join?code=K7M2QX (US4.1 AC3).
 */
export type AuthRedirectState = { from: string };

/**
 * Router state a page sets on itself before closing the session on purpose
 * (US1.3). RequireSession then hands `loginState` to /login instead of
 * remembering the page. Without it, both navigate to /login when the session
 * closes and RequireSession, which goes last, would erase the other's state.
 */
export type SigningOutState = { signingOut: true; loginState: unknown };

export function signingOutState(loginState: unknown): SigningOutState {
  return { signingOut: true, loginState };
}

function isSigningOutState(state: unknown): state is SigningOutState {
  return (
    typeof state === "object" &&
    state !== null &&
    "signingOut" in state &&
    state.signingOut === true
  );
}

/** Router state for /login when a page needs a session and there is none. */
export function loginStateFor(location: {
  pathname: string;
  search: string;
  state: unknown;
}): unknown {
  if (isSigningOutState(location.state)) {
    return location.state.loginState;
  }
  const state: AuthRedirectState = { from: location.pathname + location.search };
  return state;
}

/**
 * Where to go after signing in: the stored in-app path, or home.
 * Only paths of this app are accepted ("/..."), never "//other.site".
 */
export function redirectPathAfterAuth(state: unknown): string {
  if (
    typeof state === "object" &&
    state !== null &&
    "from" in state &&
    typeof state.from === "string" &&
    state.from.startsWith("/") &&
    !state.from.startsWith("//")
  ) {
    return state.from;
  }
  return "/";
}
