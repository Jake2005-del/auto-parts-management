import { randomUUID } from "node:crypto";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  calculateSalePreview,
  formatPkrCents,
  formatPkrPrice,
} from "@/lib/sales";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  EditSaleDraftForm,
  type SaleCustomerOption,
  type SaleLineValue,
  type SaleStockOption,
} from "../sale-form";
import { CancelSaleForm, IssueSaleForm } from "../sale-transitions";
import { InvoicePrintControls } from "../invoice-print-controls";

type ProfileRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

type SaleStatus = "draft" | "issued" | "cancelled";

type SaleRecord = {
  id: number;
  invoice_number: string | null;
  customer_id: number | null;
  status: SaleStatus;
  subtotal: number | string;
  discount_amount: number | string;
  grand_total: number | string;
  payment_method: "cash" | null;
  payment_status: "unpaid" | "paid";
  created_at: string;
  issued_at: string | null;
  cancelled_at: string | null;
  shop_name_snapshot: string | null;
  address_snapshot: string | null;
  phone_snapshot: string | null;
  email_snapshot: string | null;
  currency_snapshot: "PKR" | null;
  invoice_prefix_snapshot: string | null;
  invoice_footer_snapshot: string | null;
  logo_object_path_snapshot: string | null;
};

type SaleItemRecord = {
  id: number;
  line_number: number;
  item_id: string;
  variant_id: number | null;
  quantity: number;
  item_name_snapshot: string;
  item_identifier_snapshot: string | null;
  origin_snapshot: string | null;
  quality_snapshot: string | null;
  unit_selling_price: number | string | null;
  line_total: number | string | null;
  return_allowed_snapshot: boolean | null;
  return_days_snapshot: number | null;
  warranty_allowed_snapshot: boolean | null;
};

export default async function SaleDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ issued?: string; cancelled?: string }>;
}) {
  const [{ id }, notices] = await Promise.all([params, searchParams]);
  const saleId = Number(id);
  if (!Number.isSafeInteger(saleId) || saleId <= 0) redirect("/sales");

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  const role = profile?.role as ProfileRole | undefined;
  if (!role) redirect("/dashboard");

  const { data: saleData, error: saleError } = await supabase
    .from("sales")
    .select(
      "id, invoice_number, customer_id, status, subtotal, discount_amount, grand_total, payment_method, payment_status, created_at, issued_at, cancelled_at, shop_name_snapshot, address_snapshot, phone_snapshot, email_snapshot, currency_snapshot, invoice_prefix_snapshot, invoice_footer_snapshot, logo_object_path_snapshot",
    )
    .eq("id", saleId)
    .eq("is_fictional", true)
    .maybeSingle();

  if (saleError || !saleData) {
    return (
      <main className="page">
        <section className="container">
          <p className="form-message form-message-error" role="alert">
            Sale not found or unable to load it.
          </p>
          <Link className="button button-secondary" href="/sales">
            Back to sales
          </Link>
        </section>
      </main>
    );
  }

  const sale = saleData as SaleRecord;
  let logoUrl: string | null = null;
  let logoLoadError = false;
  if (sale.logo_object_path_snapshot) {
    const { data, error } = await supabase.storage
      .from("business-logos")
      .createSignedUrl(sale.logo_object_path_snapshot, 3600);
    if (error) {
      console.error("Unable to create saved invoice logo URL.", {
        code: error.name,
      });
      logoLoadError = true;
    } else {
      logoUrl = data.signedUrl;
    }
  }

  const [{ data: itemRows, error: linesError }, customerResult] =
    await Promise.all([
      supabase
        .from("sale_items")
        .select(
          "id, line_number, item_id, variant_id, quantity, item_name_snapshot, item_identifier_snapshot, origin_snapshot, quality_snapshot, unit_selling_price, line_total, return_allowed_snapshot, return_days_snapshot, warranty_allowed_snapshot",
        )
        .eq("sale_id", saleId)
        .order("line_number"),
      sale.customer_id === null
        ? Promise.resolve({ data: null, error: null })
        : supabase
            .from("customers")
            .select("id, name, phone, alternate_phone, address, city")
            .eq("id", sale.customer_id)
            .maybeSingle(),
    ]);

  const lines = (itemRows ?? []) as SaleItemRecord[];
  const customerName =
    customerResult.data?.name ?? "Walk-in customer";
  const customerContact = customerResult.data;
  const canEdit =
    (role === "owner" || role === "counter_staff") &&
    sale.status === "draft";
  const { data: canCancelSales } =
    role === "manager"
      ? await supabase.rpc("has_permission", {
          p_permission: "cancel_sales",
        })
      : { data: role === "owner" };
  const canCancel =
    (role === "owner" || canCancelSales === true) &&
    sale.status === "issued";

  let customers: SaleCustomerOption[] = [];
  let stockItems: SaleStockOption[] = [];
  let optionsError = false;
  if (canEdit) {
    const [{ data: customerOptions, error: customersError }, { data: itemOptions, error: itemsError }] =
      await Promise.all([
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
      ]);
    customers = (customerOptions ?? []) as SaleCustomerOption[];
    const itemIds = Array.from(
      new Set((itemOptions ?? []).map((variant) => variant.item_id)),
    );
    const { data: stockItemsData } = itemIds.length
      ? await supabase
          .from("stock_items")
          .select("id, name, primary_identifier")
          .in("id", itemIds)
          .eq("is_fictional", true)
      : { data: [] };
    const stockMap = new Map(
      (stockItemsData ?? []).map((item) => [
        item.id,
        {
          name: item.name,
          primary_identifier: item.primary_identifier,
        },
      ]),
    );
    stockItems = (itemOptions ?? []).map((variant) => {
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
    optionsError = Boolean(customersError || itemsError);
  }

  const draftLineValues: SaleLineValue[] = lines.map((line) => ({
    item_id: line.variant_id ? String(line.variant_id) : line.item_id,
    variant_id: line.variant_id ?? undefined,
    quantity: line.quantity,
  }));
  const preview =
    sale.status === "draft" && canEdit
      ? calculateSalePreview(
          draftLineValues,
          stockItems,
          sale.discount_amount,
        )
      : null;
  const stockItemMap = new Map(stockItems.map((item) => [item.id, item]));

  return (
    <main className="page">
      <section className="container">
        <div className="stock-page">
          <header className="dashboard-header">
            <div>
              <p className="eyebrow">Fictional sample data</p>
              <h1>{sale.invoice_number ?? `Draft #${sale.id}`}</h1>
            </div>
            <Link className="button button-secondary" href="/sales">
              Back to sales
            </Link>
          </header>

          {sale.status !== "draft" && (
            <article
              aria-label={`Invoice ${sale.invoice_number ?? sale.id}`}
              className="invoice-print-area"
            >
              <div className="invoice-document">
                <header
                  className={`invoice-header${sale.shop_name_snapshot ? " has-branding" : ""}`}
                >
                  <div className="invoice-header-main">
                    {sale.shop_name_snapshot && (
                      <div className="invoice-business-brand">
                        {logoUrl && (
                          <Image
                            alt=""
                            className="invoice-business-logo"
                            height={120}
                            loading="eager"
                            src={logoUrl}
                            unoptimized
                            width={240}
                          />
                        )}
                        <div className="invoice-business-details">
                          <h3>{sale.shop_name_snapshot}</h3>
                          {sale.address_snapshot && (
                            <p>{sale.address_snapshot}</p>
                          )}
                          {sale.phone_snapshot && (
                            <p>{sale.phone_snapshot}</p>
                          )}
                          {sale.email_snapshot && (
                            <p>{sale.email_snapshot}</p>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="invoice-header-title">
                      <p className="invoice-kicker">Sales invoice</p>
                      <h2>{sale.invoice_number}</h2>
                    </div>
                  </div>
                  {sale.status === "cancelled" ? (
                    <strong className="invoice-cancelled">CANCELLED</strong>
                  ) : (
                    <span className="invoice-status">ISSUED</span>
                  )}
                </header>
                {logoLoadError && (
                  <p className="invoice-logo-error">
                    Saved invoice logo could not be loaded.
                  </p>
                )}

                <div className="invoice-meta">
                  <section
                    aria-label="Invoice date"
                    className="invoice-meta-card"
                  >
                    <span>Invoice date</span>
                    <strong>
                      {formatPakistanTime(sale.issued_at ?? sale.created_at)}
                    </strong>
                  </section>
                  <section
                    aria-label="Customer information"
                    className="invoice-meta-card"
                  >
                    <span>Customer</span>
                    <strong>{customerName}</strong>
                    {customerContact?.phone && (
                      <span>{customerContact.phone}</span>
                    )}
                    {customerContact?.alternate_phone && (
                      <span>{customerContact.alternate_phone}</span>
                    )}
                    {customerContact?.address && (
                      <span>{customerContact.address}</span>
                    )}
                    {customerContact?.city && (
                      <span>{customerContact.city}</span>
                    )}
                  </section>
                </div>
                <p className="invoice-history-note">
                  Customer details come from the current customer record. Item
                  descriptions and prices are the values recorded when the
                  invoice was issued.
                </p>

                <div className="invoice-table-wrap">
                  <table className="invoice-table">
                    <colgroup>
                      <col className="invoice-item-column" />
                      <col className="invoice-identifier-column" />
                      <col className="invoice-quantity-column" />
                      <col className="invoice-unit-price-column" />
                      <col className="invoice-amount-column" />
                      <col className="invoice-policy-column" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <th scope="col">Identifier</th>
                        <th className="invoice-number-cell" scope="col">
                          Qty
                        </th>
                        <th className="invoice-number-cell" scope="col">
                          Unit price
                        </th>
                        <th className="invoice-number-cell" scope="col">
                          Amount
                        </th>
                        <th scope="col">Issued policy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => (
                        <tr key={line.id}>
                          <td>
                            {line.item_name_snapshot}
                            <span className="invoice-receipt-details">
                              {line.return_allowed_snapshot === null
                                ? "Variant details captured on issue"
                                : `Origin: ${line.origin_snapshot ?? "Not specified"} | Quality: ${line.quality_snapshot ?? "Not specified"}`}
                            </span>
                            <span className="invoice-receipt-details">
                              Qty {line.quantity} ×{" "}
                              {formatPkrPrice(line.unit_selling_price)}
                            </span>
                          </td>
                          <td>{line.item_identifier_snapshot ?? "—"}</td>
                          <td className="invoice-number-cell">{line.quantity}</td>
                          <td className="invoice-number-cell">
                            {formatPkrPrice(line.unit_selling_price)}
                          </td>
                          <td className="invoice-number-cell">
                            {formatPkrPrice(line.line_total)}
                          </td>
                          <td>
                            {formatIssuedPolicy(line)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ol
                    aria-label="Invoice items"
                    className="invoice-mobile-items"
                  >
                    {lines.map((line) => (
                      <li className="invoice-mobile-item" key={line.id}>
                        <dl className="invoice-mobile-details">
                          <div className="invoice-mobile-item-name">
                            <dt>Item</dt>
                            <dd>{line.item_name_snapshot}</dd>
                          </div>
                          <div className="invoice-mobile-identifier">
                            <dt>Identifier</dt>
                            <dd>{line.item_identifier_snapshot ?? "—"}</dd>
                          </div>
                          <div>
                            <dt>Quantity</dt>
                            <dd>{line.quantity}</dd>
                          </div>
                          <div>
                            <dt>Unit price</dt>
                            <dd>{formatPkrPrice(line.unit_selling_price)}</dd>
                          </div>
                          <div className="invoice-mobile-amount">
                            <dt>Amount</dt>
                            <dd>{formatPkrPrice(line.line_total)}</dd>
                          </div>
                        </dl>
                        <div className="invoice-mobile-policy">
                          <h3>Issued policy</h3>
                          <p>{formatIssuedPolicy(line)}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="invoice-bottom">
                  <div className="invoice-settlement-details">
                    <section
                      aria-label="Payment information"
                      className="invoice-payment"
                    >
                      <h3>Payment</h3>
                      <dl className="invoice-payment-details">
                        <div>
                          <dt>Method</dt>
                          <dd>
                            {sale.payment_method
                              ? formatStatus(sale.payment_method)
                              : "Not recorded"}
                          </dd>
                        </div>
                        <div>
                          <dt>Status</dt>
                          <dd>{formatStatus(sale.payment_status)}</dd>
                        </div>
                      </dl>
                    </section>
                    {sale.status === "cancelled" && (
                      <section
                        aria-label="Cancellation information"
                        className="invoice-cancellation"
                      >
                        <h3>Cancellation</h3>
                        {sale.cancelled_at && (
                          <p>
                            Cancelled{" "}
                            {formatPakistanTime(sale.cancelled_at)}
                          </p>
                        )}
                        <p>No refund is recorded.</p>
                      </section>
                    )}
                  </div>
                  <section
                    aria-label="Invoice totals"
                    className="invoice-summary"
                  >
                    <h3>Summary</h3>
                    <dl className="invoice-totals">
                      <div>
                        <dt>Subtotal</dt>
                        <dd>{formatPkrPrice(sale.subtotal)}</dd>
                      </div>
                      <div>
                        <dt>Discount</dt>
                        <dd>{formatPkrPrice(sale.discount_amount)}</dd>
                      </div>
                      <div className="invoice-grand-total">
                        <dt>Grand total</dt>
                        <dd>{formatPkrPrice(sale.grand_total)}</dd>
                      </div>
                    </dl>
                  </section>
                </div>

                <footer className="invoice-footer">
                  <p>
                    {sale.invoice_footer_snapshot ??
                      (sale.status === "cancelled"
                        ? "Cancelled invoice record"
                        : "Thank you for your business.")}
                  </p>
                  <div className="invoice-print-controls">
                    <InvoicePrintControls />
                    <p>
                      To save a PDF, choose “Save as PDF” in your browser’s
                      print dialog.
                    </p>
                  </div>
                </footer>
              </div>
            </article>
          )}

          {notices.issued === "yes" && (
            <p className="form-message form-message-success" role="status">
              Sale issued. Stock was updated and the invoice is recorded as paid
              in cash.
            </p>
          )}
          {notices.issued === "duplicate" && (
            <p className="form-message form-message-success" role="status">
              This issue request was already completed. No duplicate invoice
              was created.
            </p>
          )}
          {notices.cancelled === "yes" && (
            <p className="form-message form-message-success" role="status">
              Sale cancelled and stock restored. No refund was recorded.
            </p>
          )}
          {(linesError || customerResult.error) && (
            <p className="form-message form-message-error" role="alert">
              Some sale details could not be loaded.
            </p>
          )}

          {sale.status === "draft" && (
            <>
              <section
                className="stock-card"
                aria-labelledby="sale-summary-title"
              >
                <h2 id="sale-summary-title">Sale summary</h2>
                <dl className="party-details purchase-summary">
                  <div>
                    <dt>Customer</dt>
                    <dd>{customerName}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{formatStatus(sale.status)}</dd>
                  </div>
                  <div>
                    <dt>Payment status</dt>
                    <dd>{formatStatus(sale.payment_status)}</dd>
                  </div>
                  <div>
                    <dt>Payment method</dt>
                    <dd>
                      {sale.payment_method
                        ? formatStatus(sale.payment_method)
                        : "Not issued"}
                    </dd>
                  </div>
                  <div>
                    <dt>Subtotal</dt>
                    <dd>
                      {sale.status === "draft"
                        ? preview
                          ? formatPkrCents(preview.subtotalCents)
                          : "Calculated at issue"
                        : formatPkrPrice(sale.subtotal)}
                    </dd>
                  </div>
                  <div>
                    <dt>Discount</dt>
                    <dd>{formatPkrPrice(sale.discount_amount)}</dd>
                  </div>
                  <div>
                    <dt>Grand total</dt>
                    <dd>
                      {sale.status === "draft"
                        ? preview
                          ? formatPkrCents(preview.grandTotalCents)
                          : "Calculated at issue"
                        : formatPkrPrice(sale.grand_total)}
                    </dd>
                  </div>
                  <div>
                    <dt>Created</dt>
                    <dd>{formatPakistanTime(sale.created_at)}</dd>
                  </div>
                  {sale.issued_at && (
                    <div>
                      <dt>Issued</dt>
                      <dd>{formatPakistanTime(sale.issued_at)}</dd>
                    </div>
                  )}
                  {sale.cancelled_at && (
                    <div>
                      <dt>Cancelled</dt>
                      <dd>{formatPakistanTime(sale.cancelled_at)}</dd>
                    </div>
                  )}
                </dl>
              </section>

              <section
                className="stock-card"
                aria-labelledby="sale-lines-title"
              >
                <h2 id="sale-lines-title">Sale items</h2>
                {lines.length === 0 ? (
                  <p>No sale items were found.</p>
                ) : (
                  <div className="stock-table-wrap">
                    <table className="stock-table">
                      <thead>
                        <tr>
                          <th scope="col">Part</th>
                          <th scope="col">Identifier</th>
                          <th scope="col">Quantity</th>
                          <th scope="col">Unit price</th>
                          <th scope="col">Line total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line) => (
                          <tr key={line.id}>
                            <td>{line.item_name_snapshot}</td>
                            <td>
                              {line.item_identifier_snapshot ??
                                "Not provided"}
                            </td>
                            <td>{line.quantity}</td>
                            <td>
                              {line.unit_selling_price === null
                                ? sale.status === "draft" && canEdit
                                  ? `Current: ${formatPkrPrice(stockItemMap.get(line.item_id)?.selling_price ?? null)}`
                                  : "Set on issue"
                                : formatPkrPrice(line.unit_selling_price)}
                            </td>
                            <td>
                              {line.line_total === null
                                ? "Calculated on issue"
                                : formatPkrPrice(line.line_total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {canEdit && (
            <section className="stock-card" aria-labelledby="edit-sale-title">
              <h2 id="edit-sale-title">Edit draft</h2>
              {optionsError ? (
                <p className="form-message form-message-error" role="alert">
                  Unable to load customers or stock items. Please try again.
                </p>
              ) : (
                <EditSaleDraftForm
                  saleId={sale.id}
                  customers={customers}
                  items={stockItems}
                  initialCustomerId={sale.customer_id}
                  initialDiscount={sale.discount_amount}
                  initialLines={draftLineValues}
                />
              )}
            </section>
          )}

          {sale.status === "draft" && preview && (
            <section className="stock-card" aria-labelledby="sale-review-title">
              <h2 id="sale-review-title">Review before issuing</h2>
              {preview.messages.length > 0 && (
                <ul>
                  {preview.messages.map((message) => (
                    <li className="form-message form-message-warning" key={message}>
                      {message}
                    </li>
                  ))}
                </ul>
              )}
              <dl className="party-details">
                <div>
                  <dt>Current-price subtotal</dt>
                  <dd>{formatPkrCents(preview.subtotalCents)}</dd>
                </div>
                <div>
                  <dt>Discount</dt>
                  <dd>{formatPkrPrice(sale.discount_amount)}</dd>
                </div>
                <div>
                  <dt>Estimated cash total</dt>
                  <dd>{formatPkrCents(preview.grandTotalCents)}</dd>
                </div>
              </dl>
              {optionsError ? (
                <p className="form-message form-message-error" role="alert">
                  Current stock and prices could not be verified. Reload before
                  issuing.
                </p>
              ) : canEdit ? (
                <IssueSaleForm
                  saleId={sale.id}
                  idempotencyKey={randomUUID()}
                  totalCents={preview.grandTotalCents}
                  canIssue={preview.canIssue}
                />
              ) : (
                <p>Only an Owner or Counter Staff can issue a sale.</p>
              )}
            </section>
          )}

          {canCancel && (
            <section className="stock-card" aria-labelledby="cancel-sale-title">
              <h2 id="cancel-sale-title">Cancel issued sale</h2>
              <p>
                Cancellation preserves the invoice and records stock-restoring
                movements. Refunds are not included in this workflow.
              </p>
              <CancelSaleForm
                saleId={sale.id}
                invoiceNumber={sale.invoice_number ?? `Sale ${sale.id}`}
              />
            </section>
          )}
        </div>
      </section>
    </main>
  );
}

function formatIssuedPolicy(line: SaleItemRecord) {
  if (line.return_allowed_snapshot === null) return "Not snapshotted";

  const returnPolicy = line.return_allowed_snapshot
    ? `Return ${line.return_days_snapshot ?? 0} day(s)`
    : "No return";
  const warrantyPolicy = line.warranty_allowed_snapshot
    ? "Warranty"
    : "No warranty";

  return `${returnPolicy}; ${warrantyPolicy}`;
}

function formatStatus(value: string) {
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatPakistanTime(value: string) {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(value));
}
