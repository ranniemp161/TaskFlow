import { useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import type { Credentials } from "@/hooks/useSession";
import { FormError } from "@/components/ui/Alerts";

type Props = {
  /** True until the first account exists: show "create account" instead. */
  registrationOpen: boolean;
  onSubmit: (mode: "login" | "register", input: Credentials) => Promise<void>;
};

export function AuthScreen({ registrationOpen, onSubmit }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
      <form className="auth-card" onSubmit={handleSubmit}>
        <div className="brand auth-brand">
          <span className="brand-icon" aria-hidden="true">
            ✓
          </span>
          TaskFlow
        </div>
        <h1>{registrationOpen ? "Create your account" : "Sign in"}</h1>
        <p className="dialog-description">
          {registrationOpen
            ? "This is the first account, and the only one. Sign-up closes after it's created. If your email is already a person in the workspace, that person becomes your account."
            : "Sign in to open your workspace."}
        </p>
        <FormError message={error} />
        <fieldset disabled={busy}>
          {registrationOpen && (
            <label>
              Name
              <input name="name" required maxLength={255} autoComplete="name" />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              autoFocus
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={registrationOpen ? 8 : undefined}
              maxLength={128}
              autoComplete={
                registrationOpen ? "new-password" : "current-password"
              }
            />
          </label>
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
