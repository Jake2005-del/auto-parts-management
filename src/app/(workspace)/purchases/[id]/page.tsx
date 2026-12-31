import Link from "next/link";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CancelPurchaseForm } from "../cancel-purchase-form";
import { MarkOrderedForm } from "../mark-ordered-form";
import { ReceiveGoodsForm } from "../receive-goods-form";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

export default async function PurchaseDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const purchaseId = Number(id);
  if (!Number.isSafeInteger(purchaseId) || purchaseId <= 0) redirect("/purchases");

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
  if (!role) redirect("/dashboard");

  const { data: purchase, error: purchaseError } = await supabase
    .from("purchases")
    .select("id, purchase_number, supplier_id, status, subtotal, discount_amount, tax_percent, tax_amount, grand_total, notes, created_at")
    .eq("id", purchaseId)
    .eq("is_fictional", true)
    .maybeSingle();

  if (purchaseError || !purchase) {
    return (
      <main className="page">
        <section className="container">
          <p className="form-message form-message-error" role="alert">
            Purchase not found or unable to load it.
          </p>
          <Link className="button button-secondary" href="/purchases">
            Back to purchases
          </Link>
        </section>
      </main>
    );
  }

  const [
    { data: supplier },
    { data: itemRows },
    { data: locations },
    { data: receipts },
  ] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("id", purchase.supplier_id)
      .maybeSingle(),
    supabase
      .from("purchase_items")
      .select("id, item_id, variant_id, quantity, unit_price, line_subtotal, received_quantity, cancelled_quantity")
      .eq("purchase_id", purchaseId)
      .order("id"),
    supabase
      .from("godown_locations")
      .select("id, label")
      .eq("is_fictional", true)
      .order("label"),
    supabase
      .from("goods_receipts")
      .select("id, receipt_number, received_at, notes")
      .eq("purchase_id", purchaseId)
      .order("received_at", { ascending: false }),
  ]);

  const itemIds = Array.from(
    new Set((itemRows ?? []).map((item) => item.item_id)),
  );
  const { data: stockItems } = itemIds.length
    ? await supabase
        .from("stock_items")
        .select("id, name")
        .in("id", itemIds)
    : { data: [] };
  const itemNames = new Map(
    (stockItems ?? []).map((item) => [item.id, item.name]),
  );
  const variantIds = Array.from(
    new Set((itemRows ?? []).map((item) => item.variant_id).filter((id): id is number => id !== null)),
  );
  const { data: variants } = variantIds.length
    ? await supabase
        .from("stock_variants")
        .select("id, origin, quality, identifier")
        .in("id", variantIds)
    : { data: [] };
  const variantNames = new Map(
    (variants ?? []).map((variant) => [
      variant.id,
      [variant.origin, variant.quality].filter(Boolean).join(" / ") ||
        variant.identifier ||
        "Variant",
    ]),
  );
  const locationNames = new Map(
    (locations ?? []).map((location) => [location.id, location.label]),
  );
  const lines = (itemRows ?? []).map((line) => ({
    id: line.id,
    item_id: line.item_id,
    quantity: line.quantity,
    received_quantity: line.received_quantity,
    cancelled_quantity: line.cancelled_quantity ?? 0,
    item_name:
      `${itemNames.get(line.item_id) ?? "Stock item"} — ${
        line.variant_id
          ? variantNames.get(line.variant_id) ?? "Variant"
          : "Default variant"
      }`,
  }));
  const receiptIds = (receipts ?? []).map((receipt) => receipt.id);
  const { data: receiptItems } = receiptIds.length
    ? await supabase
        .from("goods_receipt_items")
        .select("receipt_id, purchase_item_id, location_id, received_quantity")
        .in("receipt_id", receiptIds)
        .order("id")
    : { data: [] };
  const purchaseItemNames = new Map(
    lines.map((line) => [line.id, line.item_name]),
  );
  const canReceive =
    role === "owner" || role === "warehouse_godown_staff";
  const { data: canCancelPurchases } =
    role === "manager"
      ? await supabase.rpc("has_permission", {
          p_permission: "cancel_purchases",
        })
      : { data: role === "owner" };
  const canCancel =
    role === "owner" || canCancelPurchases === true;
  const remainingExists = lines.some(
    (line) =>
      line.quantity >
      line.received_quantity + (line.cancelled_quantity ?? 0),
  );

  return (
    <main className="page">
      <section className="container">
        <div className="stock-page">
          <header className="dashboard-header">
            <div>
              <p className="eyebrow">Purchase</p>
              <h1>{purchase.purchase_number}</h1>
            </div>
            <Link className="button button-secondary" href="/purchases">
              Back to purchases
            </Link>
          </header>

          <section className="stock-card" aria-labelledby="purchase-summary-title">
            <h2 id="purchase-summary-title">Purchase summary</h2>
            <dl className="party-details purchase-summary">
              <div><dt>Supplier</dt><dd>{supplier?.name ?? "Supplier"}</dd></div>
              <div><dt>Status</dt><dd>{formatStatus(purchase.status)}</dd></div>
              <div><dt>Subtotal</dt><dd>PKR {Number(purchase.subtotal).toFixed(2)}</dd></div>
              <div><dt>Discount</dt><dd>PKR {Number(purchase.discount_amount).toFixed(2)}</dd></div>
              <div><dt>Tax</dt><dd>{Number(purchase.tax_percent).toFixed(2)}%</dd></div>
              <div><dt>Tax amount</dt><dd>PKR {Number(purchase.tax_amount).toFixed(2)}</dd></div>
              <div><dt>Grand total</dt><dd>PKR {Number(purchase.grand_total).toFixed(2)}</dd></div>
              <div><dt>Notes</dt><dd>{purchase.notes ?? "None"}</dd></div>
            </dl>
          </section>

          <section className="stock-card" aria-labelledby="purchase-lines-title">
            <h2 id="purchase-lines-title">Part lines</h2>
            <div className="stock-table-wrap">
              <table className="stock-table">
                <thead>
                  <tr>
                    <th scope="col">Part</th>
                    <th scope="col">Ordered</th>
                    <th scope="col">Received</th>
                    <th scope="col">Cancelled</th>
                    <th scope="col">Remaining</th>
                    <th scope="col">Unit price</th>
                    <th scope="col">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.id}>
                      <td>{line.item_name}</td>
                      <td>{line.quantity}</td>
                      <td>{line.received_quantity}</td>
                      <td>{line.cancelled_quantity}</td>
                      <td>
                        {line.quantity -
                          line.received_quantity -
                          line.cancelled_quantity}
                      </td>
                      <td>
                        PKR {Number((itemRows ?? []).find((item) => item.id === line.id)?.unit_price).toFixed(2)}
                      </td>
                      <td>
                        PKR {Number((itemRows ?? []).find((item) => item.id === line.id)?.line_subtotal).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {canReceive && remainingExists &&
            (purchase.status === "ordered" ||
              purchase.status === "partially_received") && (
              <ReceiveGoodsForm
                purchaseId={purchaseId}
                lines={lines}
                locations={locations ?? []}
              />
            )}

          {canCancel &&
            purchase.status === "draft" && (
              <section className="stock-card" aria-labelledby="order-purchase-title">
                <h2 id="order-purchase-title">Order purchase</h2>
                <p>
                  Draft purchases do not affect inventory. Mark it ordered only
                  when goods can begin to be received.
                </p>
                <MarkOrderedForm purchaseId={purchaseId} />
              </section>
            )}

          {canCancel &&
            remainingExists &&
            purchase.status !== "cancelled" &&
            purchase.status !== "received" && (
              <section className="stock-card" aria-labelledby="cancel-purchase-title">
                <h2 id="cancel-purchase-title">Cancel unreceived quantity</h2>
                <p>
                  This cancels the remaining quantity. Any goods already received
                  will remain in stock.
                </p>
                <CancelPurchaseForm purchaseId={purchaseId} />
              </section>
            )}

          <section className="stock-card" aria-labelledby="receipt-history-title">
            <h2 id="receipt-history-title">Goods receiving history</h2>
            {(receipts ?? []).length === 0 ? (
              <p>No goods have been received.</p>
            ) : (
              <ol className="movement-list">
                {(receipts ?? []).map((receipt) => (
                  <li key={receipt.id}>
                    <strong>{receipt.receipt_number}</strong>
                    <span>
                      {(receiptItems ?? [])
                        .filter((item) => item.receipt_id === receipt.id)
                        .map((item) =>
                          `${purchaseItemNames.get(item.purchase_item_id) ?? "Stock item"}: ${item.received_quantity} at ${locationNames.get(item.location_id) ?? "Location"}`,
                        )
                        .join("; ") || "No receipt line details"}
                      {receipt.notes ? ` — ${receipt.notes}` : ""}
                    </span>
                    <time dateTime={receipt.received_at}>
                      {new Intl.DateTimeFormat("en-PK", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "Asia/Karachi",
                      }).format(new Date(receipt.received_at))}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

function formatStatus(status: string) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
