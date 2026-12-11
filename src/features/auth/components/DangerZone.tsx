import Button from "../../../components/ui/Button";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import FormAlert from "../../../components/ui/FormAlert";
import PasswordField from "../../../components/ui/PasswordField";
import { useDeleteAccount } from "../hooks/useDeleteAccount";

/**
 * «Zona de perill» at the end of «El meu compte» (US1.3): «Eliminar el
 * compte», confirmed in a dialog with the password.
 */
export default function DangerZone() {
  const { isOpen, password, errors, isDeleting, open, cancel, setPassword, confirm } =
    useDeleteAccount();

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-danger">Zona de perill</h2>
      <div className="flex flex-col gap-3 rounded-2xl border border-danger bg-white p-4">
        <p className="text-sm text-slate-600">
          Si elimines el compte, s'esborraran els teus moviments, comptes, deutes i pressupostos,
          i sortiràs de tots els teus grups. No es pot desfer.
        </p>
        <Button variant="danger" onClick={open}>
          Eliminar el compte
        </Button>
      </div>
      <ConfirmDialog
        open={isOpen}
        title="Eliminar el compte"
        description="Aquesta acció no es pot desfer. Escriu la teva contrasenya per confirmar-ho."
        confirmLabel="Eliminar el compte"
        loading={isDeleting}
        onConfirm={() => void confirm()}
        onCancel={cancel}
      >
        {errors.alert && (
          <FormAlert title={errors.alert.title} description={errors.alert.description} />
        )}
        <PasswordField
          label="Contrasenya"
          name="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          disabled={isDeleting}
        />
      </ConfirmDialog>
    </section>
  );
}
