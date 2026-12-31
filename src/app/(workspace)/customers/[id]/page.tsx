import Link from "next/link";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CustomerForm } from "../customer-form";
import { CustomerStatusForm } from "../customer-status-form";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const customerId = Number(id);
  if (!Number.isSafeInteger(customerId) || customerId <= 0) {
    redirect("/customers");
  }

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
  const role = profile?.role;

  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .select("id, name, phone, alternate_phone, address, city, notes, status")
    .eq("id", customerId)
    .eq("is_fictional", true)
    .maybeSingle();

  if (customerError || !customer) {
    redirect("/customers");
  }

  const canManage =
    role === "owner" || role === "counter_staff";

  return (
    <main className="page">
      <section className="container stock-page">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">Fictional sample data</p>
            <h1>{customer.name}</h1>
          </div>
          <Link className="button button-secondary" href="/customers">
            Back to customers
          </Link>
        </header>

        <section className="party-card">
          <dl className="party-details">
            <div><dt>Phone</dt><dd>{customer.phone ?? "Not provided"}</dd></div>
            <div><dt>Alternate Phone</dt><dd>{customer.alternate_phone ?? "Not provided"}</dd></div>
            <div><dt>City</dt><dd>{customer.city ?? "Not provided"}</dd></div>
            <div><dt>Status</dt><dd className={`party-status party-status-${customer.status}`}>{customer.status}</dd></div>
            <div><dt>Address</dt><dd>{customer.address ?? "Not provided"}</dd></div>
            <div><dt>Notes</dt><dd>{customer.notes ?? "Not provided"}</dd></div>
          </dl>
        </section>

        {canManage && (
          <section className="stock-card" aria-labelledby="edit-customer-title">
            <h2 id="edit-customer-title">Edit customer</h2>
            <CustomerForm customer={customer} />
            <CustomerStatusForm customerId={customer.id} status={customer.status} />
          </section>
        )}
      </section>
    </main>
  );
}
