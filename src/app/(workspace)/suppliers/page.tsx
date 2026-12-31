import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupplierForm } from "./supplier-form";
import { SupplierList } from "./supplier-list";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

export default function SuppliersPage() {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading suppliers…</p>}>
          <AuthenticatedSuppliers />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedSuppliers() {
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
        <h1>Suppliers</h1>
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

  const { data: suppliers, error: suppliersError } = await supabase
    .from("suppliers")
    .select("id, name, contact_person, phone, alternate_phone, address, city, notes, status")
    .eq("is_fictional", true)
    .order("name")
    .order("id");

  const canManage =
    role === "owner" || role === "warehouse_godown_staff";

  return (
    <div className="stock-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Fictional sample data</p>
          <h1>Suppliers</h1>
        </div>
        <Link className="button button-secondary" href="/dashboard">
          Back to dashboard
        </Link>
      </header>

      {suppliersError && (
        <p className="form-message form-message-error" role="alert">
          Unable to load suppliers. Please try again.
        </p>
      )}

      {canManage && (
        <section className="stock-card" aria-labelledby="create-supplier-title">
          <h2 id="create-supplier-title">Create supplier</h2>
          <SupplierForm />
        </section>
      )}

      <SupplierList
        suppliers={suppliers ?? []}
        canManage={canManage}
        loadError={Boolean(suppliersError)}
      />
    </div>
  );
}
