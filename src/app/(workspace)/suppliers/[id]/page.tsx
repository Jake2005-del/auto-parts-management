import Link from "next/link";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupplierForm } from "../supplier-form";
import { SupplierStatusForm } from "../supplier-status-form";

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supplierId = Number(id);
  if (!Number.isSafeInteger(supplierId) || supplierId <= 0) {
    redirect("/suppliers");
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

  const { data: supplier, error: supplierError } = await supabase
    .from("suppliers")
    .select("id, name, contact_person, phone, alternate_phone, address, city, notes, status")
    .eq("id", supplierId)
    .eq("is_fictional", true)
    .maybeSingle();

  if (supplierError || !supplier) {
    redirect("/suppliers");
  }

  const canManage =
    role === "owner" || role === "warehouse_godown_staff";

  return (
    <main className="page">
      <section className="container stock-page">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">Fictional sample data</p>
            <h1>{supplier.name}</h1>
          </div>
          <Link className="button button-secondary" href="/suppliers">
            Back to suppliers
          </Link>
        </header>

        <section className="party-card">
          <dl className="party-details">
            <div><dt>Contact Person</dt><dd>{supplier.contact_person ?? "Not provided"}</dd></div>
            <div><dt>Phone</dt><dd>{supplier.phone ?? "Not provided"}</dd></div>
            <div><dt>Alternate Phone</dt><dd>{supplier.alternate_phone ?? "Not provided"}</dd></div>
            <div><dt>City</dt><dd>{supplier.city ?? "Not provided"}</dd></div>
            <div><dt>Status</dt><dd className={`party-status party-status-${supplier.status}`}>{supplier.status}</dd></div>
            <div><dt>Address</dt><dd>{supplier.address ?? "Not provided"}</dd></div>
            <div><dt>Notes</dt><dd>{supplier.notes ?? "Not provided"}</dd></div>
          </dl>
        </section>

        {canManage && (
          <section className="stock-card" aria-labelledby="edit-supplier-title">
            <h2 id="edit-supplier-title">Edit supplier</h2>
            <SupplierForm supplier={supplier} />
            <SupplierStatusForm supplierId={supplier.id} status={supplier.status} />
          </section>
        )}
      </section>
    </main>
  );
}
