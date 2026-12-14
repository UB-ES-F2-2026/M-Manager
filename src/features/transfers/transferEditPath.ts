/** URL of the edit screen of a transfer (US3.6). Must match the route in App.tsx. */
export function transferEditPath(id: string): string {
  return `/transfers/${id}/edit`;
}
