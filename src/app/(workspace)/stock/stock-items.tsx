"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui";

import { EditStockItemForm } from "./edit-stock-item-form";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
  primary_identifier: string | null;
  notes: string | null;
  selling_price: number | string | null;
  location_label?: string | null;
};

export function StockItems({
  items,
  loadError,
  initialSearch,
  highlightedItemId,
  canEdit,
}: {
  items: StockItem[];
  loadError: boolean;
  initialSearch: string;
  highlightedItemId: string | null;
  canEdit: boolean;
}) {
  const [query, setQuery] = useState(initialSearch);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredItems = useMemo(
    () =>
      normalizedQuery
        ? items.filter(
            (item) =>
              item.name.toLowerCase().includes(normalizedQuery) ||
              item.primary_identifier
                ?.toLowerCase()
                .includes(normalizedQuery) ||
              item.location_label?.toLowerCase().includes(normalizedQuery),
          )
        : items,
    [items, normalizedQuery],
  );

  if (filteredItems.length === 0 && loadError) return null;

  return (
    <section className="stock-items" aria-label="Fictional stock items">
      <label className="stock-field stock-search" htmlFor="stock-search">
        Search by part name or primary identifier
        <input
          autoComplete="off"
          id="stock-search"
          onChange={(event) => setQuery(event.currentTarget.value)}
          type="search"
          value={query}
        />
      </label>

      {filteredItems.length === 0 ? (
        <section className="stock-card">
          <h2>{items.length === 0 ? "No fictional stock items" : "No matches"}</h2>
          <p>
            {items.length === 0
              ? "No approved seed stock is available."
              : "Try another part name or identifier."}
          </p>
        </section>
      ) : (
        <div className="stock-table-wrap">
          <table className="stock-table">
            <thead>
              <tr>
                <th scope="col">Part name</th>
                <th scope="col">Primary identifier</th>
                <th scope="col">Selling price</th>
                <th scope="col">Current quantity</th>
                <th scope="col">Location</th>
                {canEdit && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => (
                <tr
                  key={item.id}
                  className={
                    item.id === highlightedItemId
                      ? "stock-item-highlighted"
                      : undefined
                  }
                  aria-current={
                    item.id === highlightedItemId ? "true" : undefined
                  }
                >
                  <td>{item.name}</td>
                  <td>{item.primary_identifier ?? "Not provided"}</td>
                  <td>
                    {item.selling_price === null
                      ? "Not set"
                      : `PKR ${Number(item.selling_price).toFixed(2)}`}
                  </td>
                  <td>
                    {item.quantity === 0 ? (
                      <Badge tone="danger">0 · Out of stock</Badge>
                    ) : (
                      item.quantity
                    )}
                  </td>
                  <td>{item.location_label ?? "Unassigned"}</td>
                  {canEdit && (
                    <td>
                      <details className="part-edit">
                        <summary>Edit part</summary>
                        <EditStockItemForm item={item} items={items} />
                      </details>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
