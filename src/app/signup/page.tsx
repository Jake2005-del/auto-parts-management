import Link from "next/link";

import { SignupForm } from "./signup-form";

export default function SignupPage() {
  return (
    <main className="page auth-page">
      <section className="auth-card" aria-labelledby="signup-title">
        <p className="eyebrow">Auto Parts Management</p>
        <h1 id="signup-title">Create your account</h1>
        <p className="description">
          Sign up with your email address. You’ll need to confirm it before
          accessing the dashboard.
        </p>
        <SignupForm />
        <p className="auth-links">
          Already registered? <Link href="/login">Log in</Link>
        </p>
      </section>
    </main>
  );
}
