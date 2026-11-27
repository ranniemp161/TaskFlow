import { useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import type { Credentials } from "@/hooks/useSession";
import { useFieldErrors } from "@/hooks/useFieldErrors";
import { FormError } from "@/components/ui/Alerts";
import { Field } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";

type Props = {
  /** True until any account exists: open on "Create account". */
  firstAccount: boolean;
  onSubmit: (mode: "login" | "register", input: Credentials) => Promise<void>;
};

export function AuthScreen({ firstAccount, onSubmit }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // On <main>, which stays mounted when the form remounts on a mode switch.
  const fieldsRef = useFieldErrors<HTMLElement>();
  const [mode, setMode] = useState<"login" | "register">(
    firstAccount ? "register" : "login",
  );
  const registering = mode === "register";

  function switchMode() {
    setError("");
    setMode(registering ? "login" : "register");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError("");
    try {
      await onSubmit(mode, {
        ...(registering ? { name: value("name").trim() } : {}),
        email: value("email").trim(),
        password: value("password"),
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen" ref={fieldsRef}>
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
        className="auth-card"
        onSubmit={handleSubmit}
        aria-labelledby="auth-title"
        key={mode}
      >
        <div className="brand auth-brand-compact" aria-hidden="true">
          <span className="brand-icon">✓</span>
          TaskFlow
        </div>
        <h1 id="auth-title">
          {registering ? "Create your account" : "Sign in"}
        </h1>
        <p className="auth-lead">
          {registering
            ? "Get your own private workspace: only you can see your projects, people and tasks."
            : "Welcome back. Sign in to open your workspace."}
          {registering && firstAccount && (
            <> Anything already in TaskFlow moves into your workspace.</>
          )}
        </p>
        <FormError message={error} />
        <fieldset disabled={busy}>
          {registering && (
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
                autoFocus={!registering}
              />
            )}
          </Field>
          <Field
            label="Password"
            hint={registering ? "At least 8 characters." : undefined}
            error={
              registering
                ? "Enter a password of at least 8 characters."
                : "Enter your password."
            }
          >
            {(control) => (
              <PasswordInput
                {...control}
                name="password"
                required
                minLength={registering ? 8 : undefined}
                maxLength={128}
                autoComplete={registering ? "new-password" : "current-password"}
                enterKeyHint="done"
              />
            )}
          </Field>
        </fieldset>
        <button className="primary auth-submit" disabled={busy}>
          {busy ? "Please wait…" : registering ? "Create account" : "Sign in"}
        </button>
        <p className="auth-switch">
          {registering ? "Already have an account?" : "New to TaskFlow?"}{" "}
          <button type="button" onClick={switchMode}>
            {registering ? "Sign in" : "Create an account"}
          </button>
        </p>
      </form>
    </main>
  );
}
