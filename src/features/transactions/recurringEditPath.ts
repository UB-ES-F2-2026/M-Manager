/** URL of «Moviments recurrents» (US2.6). Must match the route in App.tsx. */
export const RECURRING_LIST_PATH = "/recurring";

/** URL of «Editar el recurrent» (US2.6). Must match the route in App.tsx. */
export function recurringEditPath(id: string): string {
  return `/recurring/${id}/edit`;
}
