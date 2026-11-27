import { useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import type { Credentials } from "@/hooks/useSession";
import { useFieldErrors } from "@/hooks/useFieldErrors";
import { FormError } from "@/components/ui/Alerts";
import { Field } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";

type Props = {
  /** True until the first account exists: show "create account" instead. */
  registrationOpen: boolean;
  onSubmit: (mode: "login" | "register", input: Credentials) => Promise<void>;
};

export function AuthScreen({ registrationOpen, onSubmit }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const formRef = useFieldErrors<HTMLFormElement>();
  const mode = registrationOpen ? "register" : "login";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError("");
    try {
      await onSubmit(mode, {
        ...(registrationOpen ? { name: value("name").trim() } : {}),
        email: value("email").trim(),
        password: value("password"),
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-brand-panel" aria-hidden="true">
        <div className="brand auth-brand">
          <span className="brand-icon">✓</span>
          TaskFlow
        </div>
        <div className="auth-pitch">
          <p className="auth-pitch-title">Your work, in order.</p>
          <ul>
            <li>Projects that keep related work together</li>
            <li>Tasks with owners, status and focus</li>
            <li>Private to you, behind your own sign-in</li>
          </ul>
        </div>
        <p className="auth-foot">Small steps. Steady progress.</p>
      </section>

      <form
        ref={formRef}
        className="auth-card"
        onSubmit={handleSubmit}
        aria-labelledby="auth-title"
      >
        <div className="brand auth-brand-compact" aria-hidden="true">
          <span className="brand-icon">✓</span>
          TaskFlow
        </div>
        <h1 id="auth-title">
          {registrationOpen ? "Create your account" : "Sign in"}
        </h1>
        <p className="auth-lead">
          {registrationOpen
            ? "This is the first and only account. Sign-up closes once it's created. If your email already belongs to a person in the workspace, that person becomes your account."
            : "Welcome back. Sign in to open your workspace."}
        </p>
        <FormError message={error} />
        <fieldset disabled={busy}>
          {registrationOpen && (
            <Field label="Name" error="Enter your name.">
              {(control) => (
                <input
                  {...control}
                  name="name"
                  required
                  maxLength={255}
                  autoComplete="name"
                  enterKeyHint="next"
                  autoFocus
                />
              )}
            </Field>
          )}
          <Field
            label="Email"
            error="Enter an email address in the format you@example.com."
          >
            {(control) => (
              <input
                {...control}
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                autoFocus={!registrationOpen}
              />
            )}
          </Field>
          <Field
            label="Password"
            hint={registrationOpen ? "At least 8 characters." : undefined}
            error={
              registrationOpen
                ? "Enter a password of at least 8 characters."
                : "Enter your password."
            }
          >
            {(control) => (
              <PasswordInput
                {...control}
                name="password"
                required
                minLength={registrationOpen ? 8 : undefined}
                maxLength={128}
                autoComplete={
                  registrationOpen ? "new-password" : "current-password"
                }
                enterKeyHint="done"
              />
            )}
          </Field>
        </fieldset>
        <button className="primary auth-submit" disabled={busy}>
          {busy
            ? "Please wait…"
            : registrationOpen
              ? "Create account"
              : "Sign in"}
        </button>
      </form>
    </main>
  );
}
