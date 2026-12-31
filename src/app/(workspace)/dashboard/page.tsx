import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { Badge, type BadgeTone } from "@/components/ui";
import { formatPkrPrice } from "@/lib/sales";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DashboardRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

type DashboardMovement = {
  id: number;
  item_id: string;
  movement_type: "stock_in" | "stock_out" | "adjustment";
  quantity_delta: number;
  reason: string;
  created_at: string;
};

type DashboardSale = {
  id: number;
  invoice_number: string | null;
  status: "draft" | "issued" | "cancelled";
  grand_total: number | string;
  created_at: string;
  issued_at: string | null;
};

type DashboardPurchase = {
  id: number;
  purchase_number: string;
  status: "draft" | "ordered" | "partially_received" | "received" | "cancelled";
  grand_total: number | string;
  created_at: string;
};

type DashboardMetric = {
  id: string;
  label: string;
  count: number | null;
  error: boolean;
  note: string;
  href: string;
};

type DashboardAction = {
  label: string;
  description: string;
  href: string;
};

export default function DashboardPage() {
  return (
    <main className="page">
      <section className="container" aria-labelledby="dashboard-title">
        <Suspense
          fallback={
            <p className="dashboard-loading" role="status" aria-busy="true">
              Loading dashboard data…
            </p>
          }
        >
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

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = isDashboardRole(profile?.role) ? profile.role : null;
  if (!role) {
    return (
      <section className="dashboard-page" aria-labelledby="dashboard-title">
        <p className="eyebrow">Workspace access</p>
        <h1 id="dashboard-title">Dashboard</h1>
        <p className="form-message" role="status">
          Your account has no approved demo role. Ask the project maintainer to
          provision one before viewing business data.
        </p>
      </section>
    );
  }

  const { data: canManageStockCorrections, error: permissionError } =
    role === "manager"
      ? await supabase.rpc("has_permission", {
          p_permission: "manage_stock_corrections",
        })
      : { data: role === "owner", error: null };
  const canRecordMovement =
    role === "owner" ||
    (role === "manager" && canManageStockCorrections === true);
  const canManageCustomers = role === "owner" || role === "counter_staff";
  const canManageSuppliers =
    role === "owner" || role === "warehouse_godown_staff";

  const [
    partsResult,
    locationsResult,
    customersResult,
    suppliersResult,
    salesResult,
    purchasesResult,
    movementResult,
    stockAlertResult,
  ] = await Promise.all([
    supabase
      .from("stock_items")
      .select("id", { count: "exact", head: true })
      .eq("is_fictional", true),
    supabase
      .from("godown_locations")
      .select("id", { count: "exact", head: true })
      .eq("is_fictional", true),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("is_fictional", true),
    supabase
      .from("suppliers")
      .select("id", { count: "exact", head: true })
      .eq("is_fictional", true),
    supabase
      .from("sales")
      .select("id, invoice_number, status, grand_total, created_at, issued_at", {
        count: "exact",
      })
      .eq("is_fictional", true)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("purchases")
      .select("id, purchase_number, status, grand_total, created_at", {
        count: "exact",
      })
      .eq("is_fictional", true)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("stock_movements")
      .select("id, item_id, movement_type, quantity_delta, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("stock_items")
      .select("id, name, quantity", { count: "exact" })
      .eq("is_fictional", true)
      .eq("quantity", 0)
      .order("name")
      .limit(5),
  ]);

  const movementRows = (movementResult.data ?? []) as DashboardMovement[];
  const movementItemIds = Array.from(
    new Set(movementRows.map((movement) => movement.item_id)),
  );
  const movementItemsResult = movementItemIds.length
    ? await supabase
        .from("stock_items")
        .select("id, name")
        .in("id", movementItemIds)
        .eq("is_fictional", true)
    : { data: [], error: null };
  const itemNames = new Map(
    (movementItemsResult.data ?? []).map((item) => [item.id, item.name]),
  );
  const recentMovements = movementRows
    .filter((movement) => itemNames.has(movement.item_id))
    .slice(0, 5);
  const recentSales = (salesResult.data ?? []) as DashboardSale[];
  const recentPurchases = (purchasesResult.data ?? []) as DashboardPurchase[];

  const metrics: DashboardMetric[] = [
    {
      id: "parts",
      label: "Catalog parts",
      count: partsResult.count,
      error: Boolean(partsResult.error),
      note: "Fictional inventory records",
      href: "/stock",
    },
    {
      id: "locations",
      label: "Godown locations",
      count: locationsResult.count,
      error: Boolean(locationsResult.error),
      note: "Recorded storage locations",
      href: "/locations",
    },
    {
      id: "sales",
      label: "Sales records",
      count: salesResult.count,
      error: Boolean(salesResult.error),
      note: "Drafts, issued sales and cancellations",
      href: "/sales",
    },
    {
      id: "purchases",
      label: "Purchase records",
      count: purchasesResult.count,
      error: Boolean(purchasesResult.error),
      note: "Direct purchases and receiving",
      href: "/purchases",
    },
    {
      id: "customers",
      label: "Customers",
      count: customersResult.count,
      error: Boolean(customersResult.error),
      note: canManageCustomers ? "Customer records" : "Customer directory",
      href: "/customers",
    },
    {
      id: "suppliers",
      label: "Suppliers",
      count: suppliersResult.count,
      error: Boolean(suppliersResult.error),
      note: canManageSuppliers ? "Supplier records" : "Supplier directory",
      href: "/suppliers",
    },
  ];

  const visibleMetricIds: Record<DashboardRole, string[]> = {
    owner: ["parts", "locations", "sales", "purchases", "customers", "suppliers"],
    manager: ["parts", "locations", "sales", "purchases"],
    counter_staff: ["parts", "locations", "sales", "customers"],
    warehouse_godown_staff: ["parts", "locations", "purchases", "suppliers"],
  };
  const visibleMetrics = metrics.filter((metric) =>
    visibleMetricIds[role].includes(metric.id),
  );

  const actions: Record<DashboardRole, DashboardAction[]> = {
    owner: [
      {
        label: "Add a part",
        description: "Create a catalog record",
        href: "/stock#create-part",
      },
      {
        label: "Start a sale",
        description: "Create a sale draft",
        href: "/sales#create-sale",
      },
      {
        label: "New purchase",
        description: "Record a direct purchase",
        href: "/purchases",
      },
      {
        label: "Business settings",
        description: "Manage shop and team settings",
        href: "/settings",
      },
      ...(canRecordMovement
        ? [
            {
              label: "Record stock change",
              description: "Adjust inventory with a reason",
              href: "/stock#record-stock",
            },
          ]
        : []),
    ],
    manager: [
      {
        label: "Review inventory",
        description: "Search parts and availability",
        href: "/stock",
      },
      ...(canRecordMovement
        ? [
            {
              label: "Record stock change",
              description: "Permission confirmed for your account",
              href: "/stock#record-stock",
            },
          ]
        : []),
      {
        label: "Review sales",
        description: "View sale and invoice status",
        href: "/sales",
      },
      {
        label: "Review purchases",
        description: "View purchase and receiving status",
        href: "/purchases",
      },
    ],
    counter_staff: [
      {
        label: "Find a part",
        description: "Search stock availability",
        href: "/stock",
      },
      {
        label: "Start a sale",
        description: "Create a sale draft",
        href: "/sales#create-sale",
      },
      {
        label: "Customers",
        description: "Find or manage customer records",
        href: "/customers",
      },
    ],
    warehouse_godown_staff: [
      {
        label: "Review inventory",
        description: "Check current part quantities",
        href: "/stock",
      },
      {
        label: "Receive goods",
        description: "Open purchases ready for receiving",
        href: "/purchases",
      },
      {
        label: "Godown locations",
        description: "Find or update storage locations",
        href: "/locations",
      },
      {
        label: "Suppliers",
        description: "Find or manage supplier records",
        href: "/suppliers",
      },
    ],
  };

  const roleLabel = formatRole(role);
  const description = dashboardDescription(role);
  const stockAlertCount = stockAlertResult.count;
  const stockAlertRows = stockAlertResult.data ?? [];
  const showSales = role !== "warehouse_godown_staff";
  const showPurchases = role !== "counter_staff";

  return (
    <div className="dashboard-page">
      <header className="dashboard-header dashboard-page-header">
        <div>
          <p className="eyebrow">{roleLabel} workspace</p>
          <h1 id="dashboard-title">Dashboard</h1>
          <p className="dashboard-intro">
            {description}
            {user.email ? (
              <>
                {" "}
                Signed in as <span>{user.email}</span>.
              </>
            ) : null}
          </p>
        </div>
        <Badge tone="info">Fictional sample data</Badge>
      </header>

      <div className="dashboard-top-grid">
        <section
          className="dashboard-search-panel"
          aria-labelledby="part-search-title"
        >
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Inventory lookup</p>
              <h2 id="part-search-title">Find a part</h2>
            </div>
            <Link className="dashboard-panel-link" href="/stock">
              Browse inventory
            </Link>
          </div>
          <form
            className="stock-form dashboard-search"
            action="/stock"
            method="get"
          >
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

        <section
          className="dashboard-quick-action-panel"
          aria-labelledby="quick-actions-title"
        >
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Role-based shortcuts</p>
              <h2 id="quick-actions-title">Quick actions</h2>
            </div>
          </div>
          <div className="dashboard-action-list">
            {actions[role].map((action) => (
              <Link
                className="dashboard-action-link"
                href={action.href}
                key={action.label}
              >
                <span>
                  <strong>{action.label}</strong>
                  <small>{action.description}</small>
                </span>
                <span aria-hidden="true" className="dashboard-action-arrow">
                  →
                </span>
              </Link>
            ))}
          </div>
          {role === "manager" && permissionError && (
            <p className="form-message form-message-info" role="status">
              Stock correction access could not be confirmed, so that action is
              hidden.
            </p>
          )}
        </section>
      </div>

      <section
        className="dashboard-summary"
        aria-label={`${roleLabel} overview`}
      >
        {visibleMetrics.map((metric) => (
          <MetricCard key={metric.id} metric={metric} />
        ))}
      </section>

      <div className="dashboard-insight-grid">
        <section className="dashboard-panel" aria-labelledby="stock-alert-title">
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Inventory health</p>
              <h2 id="stock-alert-title">Stock alerts</h2>
            </div>
            {!stockAlertResult.error && stockAlertCount !== null && (
              <Badge tone={stockAlertCount ? "danger" : "success"}>
                {stockAlertCount ?? 0} at zero
              </Badge>
            )}
          </div>
          {stockAlertResult.error ? (
            <p className="form-message form-message-error" role="alert">
              Unable to load stock alerts.
            </p>
          ) : stockAlertCount === null ? (
            <p className="dashboard-empty" role="status">
              The zero-stock count is unavailable.
            </p>
          ) : stockAlertCount === 0 ? (
            <p className="dashboard-empty">
              No catalog parts are currently recorded at zero stock.
            </p>
          ) : (
            <>
              <ul className="dashboard-alert-list">
                {stockAlertRows.map((part) => (
                  <li key={part.id}>
                    <Link
                      href={`/stock?search=${encodeURIComponent(part.name)}`}
                    >
                      {part.name}
                    </Link>
                    <Badge tone="danger">0 in stock</Badge>
                  </li>
                ))}
              </ul>
              {stockAlertCount !== null &&
                stockAlertCount > stockAlertRows.length && (
                  <p className="dashboard-empty">
                    And {stockAlertCount - stockAlertRows.length} more parts at
                    zero stock.
                  </p>
                )}
            </>
          )}
          <Link className="dashboard-panel-link" href="/stock">
            Open inventory
          </Link>
        </section>

        <ActivityPanel
          title="Recent stock movements"
          eyebrow="Inventory activity"
          href="/stock"
          linkLabel="View inventory"
          error={Boolean(movementResult.error || movementItemsResult.error)}
          emptyText="No recent fictional stock movements were found."
        >
          {recentMovements.length === 0 ? null : (
            <ul className="dashboard-activity-list">
              {recentMovements.map((movement) => (
                <li key={movement.id}>
                  <Link
                    className="dashboard-activity-row"
                    href={`/stock?highlight=${encodeURIComponent(movement.item_id)}`}
                  >
                    <span className="dashboard-activity-main">
                      <strong>{itemNames.get(movement.item_id)}</strong>
                      <small>
                        {movement.reason} · {formatPakistanTime(movement.created_at)}
                      </small>
                    </span>
                    <span className="dashboard-activity-side">
                      <Badge tone={movementTone(movement.movement_type)}>
                        {formatMovementType(movement.movement_type)}
                      </Badge>
                      <small>{formatDelta(movement.quantity_delta)}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </ActivityPanel>
      </div>

      {(showSales || showPurchases) && (
        <div className="dashboard-activity-grid">
          {showSales && (
            <ActivityPanel
              title="Recent sales activity"
              eyebrow="Sales"
              href="/sales"
              linkLabel="View sales"
              error={Boolean(salesResult.error)}
              emptyText="No fictional sales are recorded."
            >
              {recentSales.length === 0 ? null : (
                <ul className="dashboard-activity-list">
                  {recentSales.map((sale) => (
                    <li key={sale.id}>
                      <Link
                        className="dashboard-activity-row"
                        href={`/sales/${sale.id}`}
                      >
                        <span className="dashboard-activity-main">
                          <strong>
                            {sale.invoice_number ?? `Draft #${sale.id}`}
                          </strong>
                          <small>
                            {formatPakistanTime(sale.issued_at ?? sale.created_at)}
                          </small>
                        </span>
                        <span className="dashboard-activity-side">
                          <Badge tone={saleTone(sale.status)}>
                            {formatStatus(sale.status)}
                          </Badge>
                          <small>
                            {sale.status === "issued"
                              ? formatPkrPrice(sale.grand_total)
                              : sale.status === "draft"
                                ? "Not issued"
                                : "Cancelled"}
                          </small>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </ActivityPanel>
          )}

          {showPurchases && (
            <ActivityPanel
              title="Recent purchase activity"
              eyebrow="Purchases"
              href="/purchases"
              linkLabel="View purchases"
              error={Boolean(purchasesResult.error)}
              emptyText="No fictional purchases are recorded."
            >
              {recentPurchases.length === 0 ? null : (
                <ul className="dashboard-activity-list">
                  {recentPurchases.map((purchase) => (
                    <li key={purchase.id}>
                      <Link
                        className="dashboard-activity-row"
                        href={`/purchases/${purchase.id}`}
                      >
                        <span className="dashboard-activity-main">
                          <strong>{purchase.purchase_number}</strong>
                          <small>{formatPakistanTime(purchase.created_at)}</small>
                        </span>
                        <span className="dashboard-activity-side">
                          <Badge tone={purchaseTone(purchase.status)}>
                            {formatStatus(purchase.status)}
                          </Badge>
                          <small>
                            {purchase.status === "draft" ||
                            purchase.status === "cancelled"
                              ? formatStatus(purchase.status)
                              : formatPkrPrice(purchase.grand_total)}
                          </small>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </ActivityPanel>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({ metric }: { metric: DashboardMetric }) {
  return (
    <Link className="dashboard-metric-card" href={metric.href}>
      <span className="dashboard-metric-label">{metric.label}</span>
      <strong className="dashboard-metric-value">
        {metric.error
          ? "—"
          : metric.count?.toLocaleString("en-PK") ?? "—"}
      </strong>
      <small>
        {metric.error
          ? "Unable to load this count"
          : metric.count === null
            ? "Count unavailable"
            : metric.note}
      </small>
    </Link>
  );
}

function ActivityPanel({
  title,
  eyebrow,
  href,
  linkLabel,
  error,
  emptyText,
  children,
}: {
  title: string;
  eyebrow: string;
  href: string;
  linkLabel: string;
  error: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  return (
    <section className="dashboard-panel" aria-label={title}>
      <div className="dashboard-section-heading">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <Link className="dashboard-panel-link" href={href}>
          {linkLabel}
        </Link>
      </div>
      {error ? (
        <p className="form-message form-message-error" role="alert">
          Unable to load this activity.
        </p>
      ) : children === null ? (
        <p className="dashboard-empty">{emptyText}</p>
      ) : (
        children
      )}
    </section>
  );
}

function sanitizeDiagnosticLabel(value: unknown): string | undefined {
  return typeof value === "string" &&
    /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value)
    ? value
    : undefined;
}

function isDashboardRole(value: unknown): value is DashboardRole {
  return (
    value === "owner" ||
    value === "manager" ||
    value === "counter_staff" ||
    value === "warehouse_godown_staff"
  );
}

function formatRole(role: DashboardRole) {
  if (role === "owner") return "Owner";
  if (role === "manager") return "Manager";
  if (role === "counter_staff") return "Counter staff";
  return "Warehouse staff";
}

function dashboardDescription(role: DashboardRole) {
  if (role === "owner") {
    return "A clear view of inventory, sales, purchasing, and business activity.";
  }
  if (role === "manager") {
    return "Review day-to-day operations, stock status, sales, and purchases.";
  }
  if (role === "counter_staff") {
    return "Find parts quickly, check availability, and start customer sales.";
  }
  return "Track stock, godown locations, and incoming goods.";
}

function formatStatus(status: string) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function saleTone(status: DashboardSale["status"]): BadgeTone {
  if (status === "issued") return "success";
  if (status === "cancelled") return "danger";
  return "warning";
}

function purchaseTone(status: DashboardPurchase["status"]): BadgeTone {
  if (status === "received") return "success";
  if (status === "cancelled") return "danger";
  if (status === "partially_received") return "warning";
  if (status === "ordered") return "info";
  return "neutral";
}

function movementTone(type: DashboardMovement["movement_type"]): BadgeTone {
  if (type === "stock_in") return "success";
  if (type === "stock_out") return "info";
  return "neutral";
}

function formatMovementType(type: DashboardMovement["movement_type"]) {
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
