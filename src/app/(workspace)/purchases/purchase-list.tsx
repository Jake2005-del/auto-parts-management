"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Badge, type BadgeTone } from "@/components/ui";

type Purchase = {
  id: number;
  purchase_number: string;
  status: string;
  grand_total: number;
  created_at: string;
  supplier_name: string;
};

function formatStatus(status: string) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function PurchaseList({
  purchases,
  loadError,
}: {
  purchases: Purchase[];
  loadError: boolean;
}) {
  const [query, setQuery] = useState("");
  const filteredPurchases = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return purchases;
    return purchases.filter((purchase) =>
      [purchase.purchase_number, purchase.supplier_name, purchase.status]
        .some((value) => value.toLowerCase().includes(normalized)),
    );
  }, [purchases, query]);

  return (
    <section aria-label="Purchase history">
      <label className="stock-field stock-search" htmlFor="purchase-search">
        Search purchases
        <input
          id="purchase-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      {loadError ? (
        <p className="form-message form-message-error" role="alert">
          Unable to load purchases.
        </p>
      ) : filteredPurchases.length === 0 ? (
        <section className="stock-card">
          <h2>{purchases.length === 0 ? "No purchases" : "No matches"}</h2>
        </section>
      ) : (
        <div className="stock-table-wrap">
          <table className="stock-table">
            <thead>
              <tr>
                <th scope="col">Purchase</th>
                <th scope="col">Supplier</th>
                <th scope="col">Status</th>
                <th scope="col">Grand total</th>
                <th scope="col">Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredPurchases.map((purchase) => (
                <tr key={purchase.id}>
                  <td>
                    <Link href={`/purchases/${purchase.id}`}>
                      {purchase.purchase_number}
                    </Link>
                  </td>
                  <td>{purchase.supplier_name}</td>
                  <td>
                    <Badge tone={purchaseStatusTone(purchase.status)}>
                      {formatStatus(purchase.status)}
                    </Badge>
                  </td>
                  <td>PKR {purchase.grand_total.toFixed(2)}</td>
                  <td>
                    {new Intl.DateTimeFormat("en-PK", {
                      dateStyle: "medium",
                      timeZone: "Asia/Karachi",
                    }).format(new Date(purchase.created_at))}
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

function purchaseStatusTone(status: string): BadgeTone {
  if (status === "received") return "success";
  if (status === "cancelled") return "danger";
  if (status === "partially_received") return "warning";
  if (status === "ordered") return "info";
  return "neutral";
}
