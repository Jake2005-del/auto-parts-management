"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Badge, type BadgeTone } from "@/components/ui";
import { formatPkrPrice } from "@/lib/sales";

export type SaleListItem = {
  id: number;
  invoice_number: string | null;
  status: "draft" | "issued" | "cancelled";
  grand_total: number;
  payment_status: "unpaid" | "paid";
  created_at: string;
  customer_name: string;
};

type SaleStatusFilter = "all" | SaleListItem["status"];

export function SalesList({
  sales,
  loadError,
}: {
  sales: SaleListItem[];
  loadError: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<SaleStatusFilter>("all");
  const filteredSales = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return sales.filter((sale) => {
      const matchesStatus = status === "all" || sale.status === status;
      const matchesQuery =
        !normalized ||
        [
          sale.invoice_number ?? `draft ${sale.id}`,
          sale.customer_name,
          sale.status,
          sale.payment_status,
        ].some((value) => value.toLowerCase().includes(normalized));
      return matchesStatus && matchesQuery;
    });
  }, [query, sales, status]);

  return (
    <section aria-label="Sales and invoices">
      <div className="sales-filters">
        <label className="stock-field stock-search" htmlFor="sales-search">
          Search invoices, customers, or status
          <input
            autoComplete="off"
            id="sales-search"
            onChange={(event) => setQuery(event.currentTarget.value)}
            type="search"
            value={query}
          />
        </label>
        <label className="stock-field" htmlFor="sales-status-filter">
          Filter by status
          <select
            id="sales-status-filter"
            onChange={(event) =>
              setStatus(event.currentTarget.value as SaleStatusFilter)
            }
            value={status}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="issued">Issued</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      </div>

      {loadError ? (
        <p className="form-message form-message-error" role="alert">
          Unable to load sales.
        </p>
      ) : filteredSales.length === 0 ? (
        <section className="stock-card">
          <h2>{sales.length === 0 ? "No sales yet" : "No matching sales"}</h2>
          <p>
            {sales.length === 0
              ? "Create a sale draft to begin."
              : "Change the search or status filter."}
          </p>
        </section>
      ) : (
        <div className="stock-table-wrap">
          <table className="stock-table">
            <thead>
              <tr>
                <th scope="col">Invoice / draft</th>
                <th scope="col">Customer</th>
                <th scope="col">Status</th>
                <th scope="col">Payment</th>
                <th scope="col">Grand total</th>
                <th scope="col">Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.map((sale) => (
                <tr key={sale.id}>
                  <td>
                    <Link href={`/sales/${sale.id}`}>
                      {sale.invoice_number ?? `Draft #${sale.id}`}
                    </Link>
                  </td>
                  <td>{sale.customer_name}</td>
                  <td>
                    <Badge tone={saleStatusTone(sale.status)}>
                      {formatStatus(sale.status)}
                    </Badge>
                  </td>
                  <td>
                    <Badge
                      tone={
                        sale.payment_status === "paid" ? "success" : "warning"
                      }
                    >
                      {formatStatus(sale.payment_status)}
                    </Badge>
                  </td>
                  <td>
                    {sale.status === "draft"
                      ? "Not issued"
                      : formatPkrPrice(sale.grand_total)}
                  </td>
                  <td>
                    {new Intl.DateTimeFormat("en-PK", {
                      dateStyle: "medium",
                      timeZone: "Asia/Karachi",
                    }).format(new Date(sale.created_at))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function formatStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function saleStatusTone(status: SaleListItem["status"]): BadgeTone {
  if (status === "issued") return "success";
  if (status === "cancelled") return "danger";
  return "warning";
}
