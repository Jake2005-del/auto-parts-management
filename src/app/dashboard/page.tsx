import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";

import { logOut } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default function DashboardPage() {
  return (
    <main className="page">
      <section className="container" aria-labelledby="dashboard-title">
        <Suspense fallback={<p>Loading your dashboard…</p>}>
          <AuthenticatedDashboard />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedDashboard() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error && error.name !== "AuthSessionMissingError") {
    const errorName = sanitizeDiagnosticLabel(error.name) ?? "AuthError";
    const errorCode = sanitizeDiagnosticLabel(error.code);
    const httpStatus =
      typeof error.status === "number" &&
      Number.isInteger(error.status) &&
      error.status >= 100 &&
      error.status <= 599
        ? error.status
        : undefined;

    console.error("Supabase getUser() failed", {
      errorName,
      ...(errorCode ? { errorCode } : {}),
      ...(httpStatus !== undefined ? { httpStatus } : {}),
      message: "Session verification failed.",
    });

    throw new Error("Unable to verify your session. Please try again.");
  }

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = profile?.role as
    | "owner_manager"
    | "counter_staff"
    | "warehouse_godown_staff"
    | undefined;
  const canManageParts =
    role === "owner_manager" || role === "counter_staff";

  const { count: partsCount, error: partsCountError } = await supabase
    .from("stock_items")
    .select("id", { count: "exact", head: true })
    .eq("is_fictional", true);

  const { count: locationsCount, error: locationsCountError } =
    await supabase
      .from("godown_locations")
      .select("id", { count: "exact", head: true })
      .eq("is_fictional", true);

  const { data: recentMovements, error: movementsError } = await supabase
    .from("stock_movements")
    .select("id, item_id, movement_type, quantity_delta, reason, created_at")
    .order("created_at", { ascending: false })
    .limit(5);

  const { data: movementItems, error: movementItemsError } = await supabase
    .from("stock_items")
    .select("id, name")
    .eq("is_fictional", true);

  const itemNames = new Map(
    (movementItems ?? []).map((item) => [item.id, item.name]),
  );
  const summaryError =
    partsCountError ||
    locationsCountError ||
    movementsError ||
    movementItemsError;

  return (
    <>
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Auto Parts Management</p>
          <h1 id="dashboard-title">Dashboard</h1>
        </div>
        <form action={logOut}>
          <button className="button button-secondary" type="submit">
            Log out
          </button>
        </form>
      </header>
      <section className="dashboard-card" aria-label="Account">
        <h2>Signed in</h2>
        <p>{user.email ?? "Your account"}</p>
      </section>
      <section className="stock-card" aria-labelledby="part-search-title">
        <h2 id="part-search-title">Find a fictional part</h2>
        <form className="stock-form dashboard-search" action="/stock" method="get">
          <label className="stock-field" htmlFor="dashboard-part-search">
            Part name or primary identifier
            <input
              autoComplete="off"
              id="dashboard-part-search"
              name="search"
              type="search"
            />
          </label>
          <button className="button" type="submit">
            Search parts
          </button>
        </form>
      </section>
      {summaryError ? (
        <p className="form-message form-message-error" role="alert">
          Unable to load some dashboard summaries. Use the workflows below.
        </p>
      ) : (
        <section className="dashboard-summary" aria-label="Demo summary">
          <div className="dashboard-card">
            <h2>Parts</h2>
            <p className="dashboard-count">{partsCount ?? 0}</p>
          </div>
          <div className="dashboard-card">
            <h2>Locations</h2>
            <p className="dashboard-count">{locationsCount ?? 0}</p>
          </div>
          <div className="dashboard-card dashboard-recent">
            <h2>Recent stock movements</h2>
            {(recentMovements ?? []).length === 0 ? (
              <p>No stock movements recorded.</p>
            ) : (
              <ul className="dashboard-movement-list">
                {(recentMovements ?? []).map((movement) => (
                  <li key={movement.id}>
                    <strong>
                      {itemNames.get(movement.item_id) ?? "Stock item"}
                    </strong>
                    <span>
                      {formatMovementType(movement.movement_type)}{" "}
                      {formatDelta(movement.quantity_delta)}
                    </span>
                    <time dateTime={movement.created_at}>
                      {formatPakistanTime(movement.created_at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
      <nav className="dashboard-actions" aria-label="Quick actions">
        {canManageParts && (
          <Link className="button" href="/stock#create-part">
            Add Part
          </Link>
        )}
        <Link className="button button-secondary" href="/locations">
          Find Location
        </Link>
        {canManageParts && (
          <Link className="button" href="/stock#record-stock">
            Record Stock Change
          </Link>
        )}
      </nav>
    </>
  );
}

function sanitizeDiagnosticLabel(value: unknown): string | undefined {
  return typeof value === "string" &&
    /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value)
    ? value
    : undefined;
}

function formatMovementType(
  type: "stock_in" | "stock_out" | "adjustment",
) {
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
