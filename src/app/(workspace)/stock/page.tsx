import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getWorkspaceContext } from "@/lib/auth/workspace-context";
import { CreateStockItemForm } from "./create-stock-item-form";
import { StockForm } from "./stock-form";
import { StockItems } from "./stock-items";
import { LocationAssignmentForm } from "./location-assignment-form";
import {
  VariantManager,
  type StockVariant,
  type VariantPolicyHistory,
} from "./variant-manager";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
  is_fictional: boolean;
  primary_identifier: string | null;
  notes: string | null;
  selling_price: number | string | null;
  location_id: number | null;
};

type GodownLocation = {
  id: number;
  label: string;
  area: string | null;
  rack: string | null;
  shelf: string | null;
  bin_box: string | null;
};

type StockMovement = {
  id: number;
  item_id: string;
  variant_id: number | null;
  movement_type: "stock_in" | "stock_out" | "adjustment";
  quantity_delta: number;
  reason: string;
  created_at: string;
};

export default function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; highlight?: string }>;
}) {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading stock management…</p>}>
          <StockPageContent searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}

async function StockPageContent({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; highlight?: string }>;
}) {
  const { search, highlight } = await searchParams;

  return (
    <AuthenticatedStock
      initialSearch={search ?? ""}
      highlightedItemId={highlight ?? null}
    />
  );
}

async function AuthenticatedStock({
  initialSearch,
  highlightedItemId,
}: {
  initialSearch: string;
  highlightedItemId: string | null;
}) {
  const { supabase, user, authError: error, profile } =
    await getWorkspaceContext();

  if (error || !user) {
    redirect("/login");
  }

  const role = profile?.role as ProfileRole | undefined;

  if (!role) {
    return (
      <>
        <p className="eyebrow">Fictional sample data</p>
        <h1>Stock Management</h1>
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

  const variantPolicyPermission =
    role === "manager"
      ? Promise.resolve(supabase.rpc("has_permission", {
          p_permission: "manage_inventory_variant_policies",
        }))
      : Promise.resolve({ data: role === "owner", error: null });
  const stockCorrectionPermission =
    role === "manager"
      ? supabase.rpc("has_permission", {
          p_permission: "manage_stock_corrections",
        })
      : Promise.resolve({ data: role === "owner", error: null });
  const policyHistoryPromise = variantPolicyPermission.then(({ data }) => {
    if (role !== "owner" && !(role === "manager" && data === true)) {
      return null;
    }

    return supabase
      .from("stock_variant_policy_history")
      .select(
        "id, variant_id, action, previous_return_allowed, previous_return_days, previous_warranty_allowed, new_return_allowed, new_return_days, new_warranty_allowed, changed_by, changed_at",
      )
      .order("changed_at", { ascending: false });
  });
  const [
    { data: itemsData, error: itemsError },
    { data: movementsData, error: movementsError },
    { data: locationsData, error: locationsError },
    { data: variantsData, error: variantsError },
    { data: canManageVariantPolicies },
    { data: canManageStockCorrections },
    policyHistoryResult,
  ] = await Promise.all([
    supabase
      .from("stock_items")
      .select("id, name, quantity, is_fictional, primary_identifier, notes, selling_price, location_id")
      .eq("is_fictional", true)
      .order("name"),
    supabase
      .from("stock_movements")
      .select("id, item_id, variant_id, movement_type, quantity_delta, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("godown_locations")
      .select("id, label, area, rack, shelf, bin_box")
      .eq("is_fictional", true)
      .order("label")
      .order("id"),
    supabase
      .from("stock_variants")
      .select("id, item_id, origin, quality, identifier, quantity, purchase_price, selling_price, location_id, is_active, is_default, return_allowed, return_days, warranty_allowed")
      .order("item_id")
      .order("id"),
    variantPolicyPermission,
    stockCorrectionPermission,
    policyHistoryPromise,
  ]);
  const policyHistoryData = policyHistoryResult?.data ?? [];
  const policyHistoryError = policyHistoryResult?.error ?? null;

  const items = (itemsData ?? []) as StockItem[];
  const movements = (movementsData ?? []) as StockMovement[];
  const locations = (locationsData ?? []) as GodownLocation[];
  const variants = (variantsData ?? []) as StockVariant[];
  const policyHistory = (policyHistoryData ?? []) as VariantPolicyHistory[];
  const canManageParts =
    role === "owner";
  const canRecordMovement =
    role === "owner" ||
    (role === "manager" && canManageStockCorrections === true);
  const itemNames = new Map(items.map((item) => [item.id, item.name]));
  const variantNames = new Map(
    variants.map((variant) => [
      variant.id,
      [variant.origin, variant.quality].filter(Boolean).join(" / ") || variant.identifier || "Variant",
    ]),
  );
  const locationNames = new Map(locations.map((location) => [location.id, location.label]));
  const itemsWithLocations = items.map((item) => ({
    ...item,
    location_label:
      item.location_id === null
        ? null
        : locationNames.get(item.location_id) ?? null,
  }));

  return (
    <div className="stock-page inventory-page">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">Fictional sample data</p>
            <h1>Stock Management</h1>
          </div>
          <Link className="button button-secondary" href="/dashboard">
            Back to dashboard
          </Link>
        </header>

        {(itemsError || movementsError || locationsError || variantsError || policyHistoryError) && (
          <p className="form-message form-message-error" role="alert">
            Unable to load stock data. Please try again.
          </p>
        )}

        <StockItems
          items={itemsWithLocations}
          loadError={Boolean(itemsError)}
          initialSearch={initialSearch}
          highlightedItemId={highlightedItemId}
          canEdit={canManageParts}
        />

        {canManageParts && (
          <section
            className="stock-card"
            id="create-part"
            aria-labelledby="create-part-title"
          >
            <h2 id="create-part-title">Create part</h2>
            <CreateStockItemForm items={items} />
          </section>
        )}

        {canRecordMovement && items.length > 0 && (
          <section
            className="stock-card"
            id="record-stock"
            aria-labelledby="record-stock-title"
          >
            <h2 id="record-stock-title">Record stock movement</h2>
            <StockForm
              items={items}
              variants={variants.filter((variant) => variant.is_active)}
            />
          </section>
        )}

        <VariantManager
          items={items.map((item) => ({ id: item.id, name: item.name }))}
          variants={variants}
          locations={locations.map((location) => ({
            id: location.id,
            label: location.label,
          }))}
          canManage={
            role === "owner" ||
            (role === "manager" && canManageVariantPolicies === true)
          }
          policyHistory={policyHistory}
        />

        {(role === "owner" || role === "warehouse_godown_staff") &&
          items.length > 0 && (
            <section className="stock-card" aria-labelledby="assign-location-title">
              <h2 id="assign-location-title">Assign godown location</h2>
              <LocationAssignmentForm items={items} locations={locations} />
            </section>
          )}

        <section className="stock-card" aria-labelledby="movement-history-title">
          <h2 id="movement-history-title">Recent movement history</h2>
          {!movementsError && (
            movements.length === 0 ? (
              <p>No stock movements recorded.</p>
            ) : (
              <ol className="movement-list">
                {movements.map((movement) => (
                  <li key={movement.id}>
                    <strong>{itemNames.get(movement.item_id) ?? "Stock item"}</strong>
                    <span>
                      {formatMovementType(movement.movement_type)}{" "}
                      {formatDelta(movement.quantity_delta)}
                    </span>
                    <span>
                      {movement.variant_id
                        ? `${variantNames.get(movement.variant_id) ?? "Variant"} — `
                        : ""}
                      {movement.reason}
                    </span>
                    <time dateTime={movement.created_at}>
                      {formatPakistanTime(movement.created_at)}
                    </time>
                  </li>
                ))}
              </ol>
            )
          )}
        </section>
    </div>
  );
}

function formatMovementType(type: StockMovement["movement_type"]) {
  if (type === "stock_in") return "Stock In";
  if (type === "stock_out") return "Stock Out";
  return "Adjustment";
}

function formatDelta(delta: number) {
  return delta > 0 ? `+${delta}` : `${delta}`;
}

function formatPakistanTime(value: string) {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(value));
}
