/** URL of «Registrar un pagament» of a debt (US3.4). Must match the route in App.tsx. */
export function debtPaymentPath(debtId: string): string {
  return `/net-worth/debts/${debtId}/pay`;
}
