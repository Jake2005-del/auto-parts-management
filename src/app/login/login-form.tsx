"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";

import { logIn, type AuthActionState } from "@/app/actions/auth";

const initialState: AuthActionState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(logIn, initialState);
  const searchParams = useSearchParams();
  const confirmationFailed = searchParams.get("error") === "confirmation";

  return (
    <form className="auth-form" action={action}>
      {confirmationFailed && (
        <p className="form-message form-message-error" role="alert">
          This confirmation link is invalid or has expired. Request a new
          signup confirmation email and try again.
        </p>
      )}
      {state.error && (
        <p className="form-message form-message-error" role="alert">
          {state.error}
        </p>
      )}
      <label className="auth-field" htmlFor="login-email">
        Email
        <input
          autoComplete="email"
          id="login-email"
          name="email"
          required
          type="email"
        />
      </label>
      <label className="auth-field" htmlFor="login-password">
        Password
        <input
          autoComplete="current-password"
          id="login-password"
          name="password"
          required
          type="password"
        />
      </label>
      <button className="button" disabled={pending} type="submit">
        {pending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
