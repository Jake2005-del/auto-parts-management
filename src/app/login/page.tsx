import Link from "next/link";
import { Suspense } from "react";

import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="page auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <p className="eyebrow">Auto Parts Management</p>
        <h1 id="login-title">Log in</h1>
        <p className="description">
          Access your account to continue to the dashboard.
        </p>
        <Suspense fallback={<p className="form-message">Loading sign-in…</p>}>
          <LoginForm />
        </Suspense>
        <p className="auth-links">
          New here? <Link href="/signup">Create an account</Link>
        </p>
      </section>
    </main>
  );
}
