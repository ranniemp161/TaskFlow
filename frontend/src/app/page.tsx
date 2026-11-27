"use client";

import { useSession } from "@/hooks/useSession";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { Workspace } from "@/components/workspace/Workspace";

/**
 * Sign-in gate. The workspace (and its data requests) only mounts once the
 * server confirms a session; the backend enforces this independently.
 */
export default function Home() {
  const { state, signIn, signOut, retry } = useSession();

  if (state.status === "signed-in")
    return <Workspace user={state.user} onSignOut={signOut} />;

  if (state.status === "signed-out")
    return (
      <AuthScreen registrationOpen={state.registrationOpen} onSubmit={signIn} />
    );

  return (
    <main className="auth-screen">
      {state.status === "error" ? (
        <div role="alert" className="alert error">
          {state.message}
          <button onClick={retry}>Retry</button>
        </div>
      ) : (
        <div className="empty">
          <span className="loader" />
          <p>Checking your session…</p>
        </div>
      )}
    </main>
  );
}
