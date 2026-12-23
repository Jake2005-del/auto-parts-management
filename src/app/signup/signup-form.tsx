"use client";

import { useActionState, useState } from "react";

import { signUp, type AuthActionState } from "@/app/actions/auth";
import {
  getPasswordRequirementStatus,
  passwordRequirements,
} from "@/lib/auth/password";

const initialState: AuthActionState = {};

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, initialState);
  const [password, setPassword] = useState("");
  const requirementStatus = getPasswordRequirementStatus(password);

  return (
    <form className="auth-form" action={action}>
      {state.error && (
        <p className="form-message form-message-error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p className="form-message form-message-success" role="status">
          {state.message}
        </p>
      )}
      <label className="auth-field" htmlFor="signup-email">
        Email
        <input
          autoComplete="email"
          id="signup-email"
          name="email"
          required
          type="email"
        />
      </label>
      <label className="auth-field" htmlFor="signup-password">
        Password
        <input
          autoComplete="new-password"
          id="signup-password"
          name="password"
          onChange={(event) => setPassword(event.currentTarget.value)}
          required
          type="password"
        />
      </label>
      <ul className="password-checklist" aria-label="Password requirements">
        {passwordRequirements.map(({ id, label }) => (
          <li
            aria-live="polite"
            data-met={requirementStatus[id]}
            key={id}
          >
            {label}
          </li>
        ))}
      </ul>
      <label className="auth-field" htmlFor="signup-confirm-password">
        Confirm password
        <input
          autoComplete="new-password"
          id="signup-confirm-password"
          name="confirmPassword"
          required
          type="password"
        />
      </label>
      <button className="button" disabled={pending} type="submit">
        {pending ? "Creating account…" : "Sign up"}
      </button>
    </form>
  );
}
