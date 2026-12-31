import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CustomerForm } from "./customer-form";
import { CustomerList } from "./customer-list";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

export default function CustomersPage() {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading customers…</p>}>
          <AuthenticatedCustomers />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedCustomers() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) redirect("/login");

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = profile?.role as ProfileRole | undefined;
  if (!role) {
    return (
      <>
        <p className="eyebrow">Fictional sample data</p>
        <h1>Customers</h1>
        <p className="form-message" role="status">
          Your account has no approved demo role. Ask the project maintainer
          to provision one.
        </p>
        <Link className="button button-secondary" href="/dashboard">
          Back to dashboard
        </Link>
      </>
    );
  }

  const { data: customers, error: customersError } = await supabase
    .from("customers")
    .select("id, name, phone, alternate_phone, address, city, notes, status")
    .eq("is_fictional", true)
    .order("name")
    .order("id");

  const canManage =
    role === "owner" || role === "counter_staff";

  return (
    <div className="stock-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Fictional sample data</p>
          <h1>Customers</h1>
        </div>
        <Link className="button button-secondary" href="/dashboard">
          Back to dashboard
        </Link>
      </header>

      {customersError && (
        <p className="form-message form-message-error" role="alert">
          Unable to load customers. Please try again.
        </p>
      )}

      {canManage && (
        <section className="stock-card" aria-labelledby="create-customer-title">
          <h2 id="create-customer-title">Create customer</h2>
          <CustomerForm />
        </section>
      )}

      <CustomerList
        customers={customers ?? []}
        canManage={canManage}
        loadError={Boolean(customersError)}
      />
    </div>
  );
}
