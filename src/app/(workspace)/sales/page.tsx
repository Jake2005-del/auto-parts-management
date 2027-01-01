import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getWorkspaceContext } from "@/lib/auth/workspace-context";
import { CreateSaleForm, type SaleCustomerOption, type SaleStockOption } from "./sale-form";
import { SalesList, type SaleListItem } from "./sales-list";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

export default function SalesPage() {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading sales…</p>}>
          <AuthenticatedSales />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedSales() {
  const { supabase, user, authError, profile } =
    await getWorkspaceContext();
  if (authError || !user) redirect("/login");

  const role = profile?.role as ProfileRole | undefined;

  if (!role) {
    return (
      <>
        <p className="eyebrow">Fictional sample data</p>
        <h1>Sales</h1>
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

  const { data: salesData, error: salesError } = await supabase
    .from("sales")
    .select(
      "id, invoice_number, customer_id, status, grand_total, payment_status, created_at, issued_at",
    )
    .eq("is_fictional", true)
    .order("created_at", { ascending: false });

  const customerIds = Array.from(
    new Set(
      (salesData ?? [])
        .map((sale) => sale.customer_id)
        .filter((id): id is number => id !== null),
    ),
  );
  const canCreate =
    role === "owner" || role === "counter_staff";
  const [customerRowsResult, createOptionsResult] = await Promise.all([
    customerIds.length
      ? supabase
        .from("customers")
        .select("id, name")
        .in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    canCreate
      ? Promise.all([
          supabase
            .from("customers")
            .select("id, name")
            .eq("is_fictional", true)
            .eq("status", "active")
            .order("name"),
          supabase
            .from("stock_variants")
            .select("id, item_id, origin, quality, identifier, quantity, selling_price")
            .eq("is_active", true)
            .order("item_id")
            .order("id"),
        ])
      : Promise.resolve(null),
  ]);
  const { data: customerRows, error: customerError } = customerRowsResult;
  const customerNames = new Map(
    (customerRows ?? []).map((customer) => [customer.id, customer.name]),
  );

  const sales: SaleListItem[] = (salesData ?? []).map((sale) => ({
    id: sale.id,
    invoice_number: sale.invoice_number,
    status: sale.status,
    grand_total: Number(sale.grand_total),
    payment_status: sale.payment_status,
    created_at: sale.issued_at ?? sale.created_at,
    customer_name:
      sale.customer_id === null
        ? "Walk-in customer"
        : customerNames.get(sale.customer_id) ?? "Customer",
  }));

  let customers: SaleCustomerOption[] = [];
  let items: SaleStockOption[] = [];
  let optionLoadError = false;

  if (canCreate && createOptionsResult) {
    const [
      { data: customerOptions, error: customersError },
      { data: itemOptions, error: itemsError },
    ] = createOptionsResult;
    customers = (customerOptions ?? []) as SaleCustomerOption[];
    const itemIds = Array.from(
      new Set((itemOptions ?? []).map((variant) => variant.item_id)),
    );
    const { data: stockItems } = itemIds.length
      ? await supabase
          .from("stock_items")
          .select("id, name, primary_identifier")
          .in("id", itemIds)
          .eq("is_fictional", true)
      : { data: [] };
    const stockMap = new Map(
      (stockItems ?? []).map((item) => [
        item.id,
        {
          name: item.name,
          primary_identifier: item.primary_identifier,
        },
      ]),
    );
    items = (itemOptions ?? []).map((variant) => {
      const stock = stockMap.get(variant.item_id);
      return {
        id: String(variant.id),
        variant_id: variant.id,
        item_id: variant.item_id,
        name: stock?.name ?? "Stock item",
        primary_identifier: stock?.primary_identifier ?? null,
        quantity: variant.quantity,
        selling_price: variant.selling_price,
        origin: variant.origin,
        quality: variant.quality,
        identifier: variant.identifier,
      };
    });
    optionLoadError = Boolean(customersError || itemsError);
  }

  return (
    <div className="stock-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Fictional sample data</p>
          <h1>Sales</h1>
        </div>
        <div className="dashboard-actions">
          {canCreate && (
            <Link className="button" href="#create-sale">
              Create sale draft
            </Link>
          )}{" "}
          <Link className="button button-secondary" href="/dashboard">
            Back to dashboard
          </Link>
        </div>
      </header>

      {(salesError || customerError) && (
        <p className="form-message form-message-error" role="alert">
          Unable to load all sales data. Please try again.
        </p>
      )}

      {canCreate && (
        <section
          className="stock-card"
          id="create-sale"
          aria-labelledby="create-sale-title"
        >
          <h2 id="create-sale-title">Create sale draft</h2>
          {optionLoadError ? (
            <p className="form-message form-message-error" role="alert">
              Unable to load customers or stock items. Please try again.
            </p>
          ) : items.length === 0 ? (
            <p>Create at least one stock item before starting a sale.</p>
          ) : (
            <CreateSaleForm customers={customers} items={items} />
          )}
        </section>
      )}

      <SalesList sales={sales} loadError={Boolean(salesError)} />
    </div>
  );
}
