import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CreateStockItemForm } from "./create-stock-item-form";
import { StockForm } from "./stock-form";
import { StockItems } from "./stock-items";
import { LocationAssignmentForm } from "./location-assignment-form";

type ProfileRole =
  | "owner_manager"
  | "counter_staff"
  | "warehouse_godown_staff";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
  is_fictional: boolean;
  primary_identifier: string | null;
  notes: string | null;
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
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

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

  const { data: itemsData, error: itemsError } = await supabase
    .from("stock_items")
    .select("id, name, quantity, is_fictional, primary_identifier, notes, location_id")
    .eq("is_fictional", true)
    .order("name");

  const { data: movementsData, error: movementsError } = await supabase
    .from("stock_movements")
    .select("id, item_id, movement_type, quantity_delta, reason, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  const { data: locationsData, error: locationsError } = await supabase
    .from("godown_locations")
    .select("id, label, area, rack, shelf, bin_box")
    .eq("is_fictional", true)
    .order("label")
    .order("id");

  const items = (itemsData ?? []) as StockItem[];
  const movements = (movementsData ?? []) as StockMovement[];
  const locations = (locationsData ?? []) as GodownLocation[];
  const canWrite =
    role === "owner_manager" || role === "counter_staff";
  const itemNames = new Map(items.map((item) => [item.id, item.name]));
  const locationNames = new Map(locations.map((location) => [location.id, location.label]));
  const itemsWithLocations = items.map((item) => ({
    ...item,
    location_label:
      item.location_id === null
        ? null
        : locationNames.get(item.location_id) ?? null,
  }));

  return (
    <div className="stock-page">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">Fictional sample data</p>
            <h1>Stock Management</h1>
          </div>
          <Link className="button button-secondary" href="/dashboard">
            Back to dashboard
          </Link>
        </header>

        {(itemsError || movementsError || locationsError) && (
          <p className="form-message form-message-error" role="alert">
            Unable to load stock data. Please try again.
          </p>
        )}

        <StockItems
          items={itemsWithLocations}
          loadError={Boolean(itemsError)}
          initialSearch={initialSearch}
          highlightedItemId={highlightedItemId}
          canEdit={role === "owner_manager" || role === "counter_staff"}
        />

        {canWrite && (
          <section
            className="stock-card"
            id="create-part"
            aria-labelledby="create-part-title"
          >
            <h2 id="create-part-title">Create part</h2>
            <CreateStockItemForm items={items} />
          </section>
        )}

        {canWrite && items.length > 0 && (
          <section
            className="stock-card"
            id="record-stock"
            aria-labelledby="record-stock-title"
          >
            <h2 id="record-stock-title">Record stock movement</h2>
            <StockForm items={items} />
          </section>
        )}

        {(role === "owner_manager" || role === "warehouse_godown_staff") &&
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
                    <span>{movement.reason}</span>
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
