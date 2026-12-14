import Button from "../../../components/ui/Button";
import TextField from "../../../components/ui/TextField";
import { useNameForm } from "../hooks/useNameForm";
import { MAX_NAME_LENGTH } from "../hooks/useRegisterForm";

type ProfileFormProps = {
  name: string;
  email: string;
};

/** «Les meves dades»: the name can change, the email is only shown (US1.3 AC1). */
export default function ProfileForm({ name: currentName, email }: ProfileFormProps) {
  const { name, error, isSaved, isSubmitting, setName, handleSubmit } = useNameForm(currentName);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-slate-900">Les meves dades</h2>
      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4"
      >
        <TextField
          label="Nom"
          name="name"
          autoComplete="name"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={error}
          disabled={isSubmitting}
        />
        <TextField
          label="Correu electrònic"
          name="email"
          type="email"
          value={email}
          hint="El correu no es pot canviar."
          disabled
        />
        <Button type="submit" loading={isSubmitting}>
          Desar el nom
        </Button>
        {isSaved && (
          <p role="status" className="text-sm text-success">
            Nom actualitzat.
          </p>
        )}
      </form>
    </section>
  );
}
