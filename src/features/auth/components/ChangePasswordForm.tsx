import Button from "../../../components/ui/Button";
import FormAlert from "../../../components/ui/FormAlert";
import PasswordField from "../../../components/ui/PasswordField";
import { useChangePasswordForm } from "../hooks/useChangePasswordForm";
import PasswordStrengthMeter from "./PasswordStrengthMeter";

/** «Canviar la contrasenya»: the current one and the new one (US1.3 AC2). */
export default function ChangePasswordForm() {
  const { fields, errors, isSaved, isSubmitting, setField, handleSubmit } =
    useChangePasswordForm();
  const { fieldErrors, alert } = errors;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-slate-900">Canviar la contrasenya</h2>
      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4"
      >
        {alert && <FormAlert title={alert.title} description={alert.description} />}
        <PasswordField
          label="Contrasenya actual"
          name="currentPassword"
          autoComplete="current-password"
          placeholder="••••••••"
          value={fields.currentPassword}
          onChange={(event) => setField("currentPassword", event.target.value)}
          error={fieldErrors.currentPassword}
          disabled={isSubmitting}
        />
        <PasswordField
          label="Contrasenya nova"
          name="newPassword"
          autoComplete="new-password"
          placeholder="••••••••"
          value={fields.newPassword}
          onChange={(event) => setField("newPassword", event.target.value)}
          error={fieldErrors.newPassword}
          hint={<PasswordStrengthMeter password={fields.newPassword} />}
          disabled={isSubmitting}
        />
        <Button type="submit" loading={isSubmitting}>
          Canviar la contrasenya
        </Button>
        {isSaved && (
          <p role="status" className="text-sm text-success">
            Contrasenya actualitzada.
          </p>
        )}
      </form>
    </section>
  );
}
