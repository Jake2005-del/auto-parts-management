import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getWorkspaceContext } from "@/lib/auth/workspace-context";
import { PurchaseForm } from "./purchase-form";
import { PurchaseList } from "./purchase-list";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

export default function PurchasesPage() {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading purchases…</p>}>
          <AuthenticatedPurchases />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedPurchases() {
  const { supabase, user, authError: error, profile } =
    await getWorkspaceContext();
  if (error || !user) redirect("/login");

  const role = profile?.role as ProfileRole | undefined;

  if (!role) {
    return (
      <>
        <p className="eyebrow">Fictional sample data</p>
        <h1>Purchases</h1>
        <p className="form-message" role="status">
          Your account has no approved demo role.
        </p>
      </>
    );
  }

  const { data: purchasesData, error: purchasesError } = await supabase
    .from("purchases")
    .select("id, purchase_number, status, grand_total, created_at, supplier_id")
    .eq("is_fictional", true)
    .order("created_at", { ascending: false });

  const supplierIds = Array.from(
    new Set((purchasesData ?? []).map((purchase) => purchase.supplier_id)),
  );
  const canCreate = role === "owner";
  const [suppliersResult, createOptionsResult] = await Promise.all([
    supplierIds.length
      ? supabase
          .from("suppliers")
          .select("id, name")
          .in("id", supplierIds)
      : Promise.resolve({ data: [] }),
    canCreate
      ? Promise.all([
          supabase
            .from("suppliers")
            .select("id, name")
            .eq("is_fictional", true)
            .eq("status", "active")
            .order("name"),
          supabase
            .from("stock_variants")
            .select("id, item_id, origin, quality, identifier, quantity")
            .eq("is_active", true)
            .order("item_id"),
        ])
      : Promise.resolve(null),
  ]);
  const { data: suppliersData } = suppliersResult;

  const supplierNames = new Map(
    (suppliersData ?? []).map((supplier) => [supplier.id, supplier.name]),
  );
  const purchases = (purchasesData ?? []).map((purchase) => ({
    id: purchase.id,
    purchase_number: purchase.purchase_number,
    status: purchase.status,
    grand_total: Number(purchase.grand_total),
    created_at: purchase.created_at,
    supplier_name: supplierNames.get(purchase.supplier_id) ?? "Supplier",
  }));

  let suppliers: { id: number; name: string }[] = [];
  let items: {
    id: number;
    item_id: string;
    name: string;
    primary_identifier: string | null;
    origin: string | null;
    quality: string | null;
    identifier: string | null;
    quantity: number;
  }[] = [];
  if (canCreate && createOptionsResult) {
    const [
      { data: activeSuppliers },
      { data: stockVariants },
    ] = createOptionsResult;
    suppliers = activeSuppliers ?? [];
    const itemIds = Array.from(
      new Set((stockVariants ?? []).map((variant) => variant.item_id)),
    );
    const { data: stockItems } = itemIds.length
      ? await supabase
          .from("stock_items")
          .select("id, name, primary_identifier")
          .in("id", itemIds)
          .eq("is_fictional", true)
      : { data: [] };
    const itemNames = new Map(
      (stockItems ?? []).map((item) => [
        item.id,
        {
          name: item.name,
          primary_identifier: item.primary_identifier,
        },
      ]),
    );
    items = (stockVariants ?? []).map((variant) => {
      const item = itemNames.get(variant.item_id);
      return {
        id: variant.id,
        item_id: variant.item_id,
        name: item?.name ?? "Stock item",
        primary_identifier: item?.primary_identifier ?? null,
        origin: variant.origin,
        quality: variant.quality,
        identifier: variant.identifier,
        quantity: variant.quantity,
      };
    });
  }

  return (
    <div className="stock-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Fictional sample data</p>
          <h1>Purchases</h1>
        </div>
        <Link className="button button-secondary" href="/dashboard">
          Back to dashboard
        </Link>
      </header>

      {canCreate && (
        <section className="stock-card" aria-labelledby="create-purchase-title">
          <h2 id="create-purchase-title">Create direct purchase</h2>
          {items.length === 0 ? (
            <p>Create at least one stock part before creating a purchase.</p>
          ) : suppliers.length === 0 ? (
            <p>Create an active supplier before creating a purchase.</p>
          ) : (
            <PurchaseForm suppliers={suppliers} items={items} />
          )}
        </section>
      )}

      <PurchaseList
        purchases={purchases}
        loadError={Boolean(purchasesError)}
      />
    </div>
  );
}
