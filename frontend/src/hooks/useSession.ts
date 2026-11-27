import { useCallback, useEffect, useState } from "react";
import { api, ApiError, errorMessage, UNAUTHORIZED_EVENT } from "@/lib/api";
import type { User } from "@/lib/types";

export type SessionState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "signed-out"; registrationOpen: boolean }
  | { status: "signed-in"; user: User };

export type Credentials = { name?: string; email: string; password: string };

/**
 * Who is signed in. The session itself is an httpOnly cookie handled by the
 * /api proxy; this hook only asks the server and reacts to 401s.
 */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const showSignIn = useCallback(async () => {
    try {
      const { registrationOpen } = await api<{ registrationOpen: boolean }>(
        "auth/status",
      );
      setState({ status: "signed-out", registrationOpen });
    } catch (err) {
      setState({ status: "error", message: errorMessage(err) });
    }
  }, []);

  useEffect(() => {
    let active = true;
    api<User>("auth/me")
      .then((user) => {
        if (active) setState({ status: "signed-in", user });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) void showSignIn();
        else setState({ status: "error", message: errorMessage(err) });
      });
    return () => {
      active = false;
    };
  }, [attempt, showSignIn]);

  // Any request that comes back 401 while signed in (e.g. an expired
  // session) returns to sign-in. An account exists, so registration is closed.
  useEffect(() => {
    const onUnauthorized = () =>
      setState((current) =>
        current.status === "signed-in"
          ? { status: "signed-out", registrationOpen: false }
          : current,
      );
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  /** Throws on failure so the form can show the message. */
  async function signIn(mode: "login" | "register", input: Credentials) {
    const { user } = await api<{ user: User }>("auth/" + mode, {
      method: "POST",
      body: JSON.stringify(input),
    });
    setState({ status: "signed-in", user });
  }

  async function signOut() {
    try {
      await api("auth/logout", { method: "POST" });
    } finally {
      await showSignIn();
    }
  }

  return {
    state,
    signIn,
    signOut,
    retry: () => {
      setState({ status: "loading" });
      setAttempt((value) => value + 1);
    },
  };
}
