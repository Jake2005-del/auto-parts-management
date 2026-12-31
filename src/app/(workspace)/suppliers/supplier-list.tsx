"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { SupplierForm } from "./supplier-form";

type SupplierRecord = {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  alternate_phone: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  status: "active" | "inactive";
};

export function SupplierList({
  suppliers,
  canManage,
  loadError,
}: {
  suppliers: SupplierRecord[];
  canManage: boolean;
  loadError: boolean;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filteredSuppliers = useMemo(
    () =>
      normalizedQuery
        ? suppliers.filter((supplier) =>
            [
              supplier.name,
              supplier.contact_person,
              supplier.phone,
              supplier.alternate_phone,
              supplier.address,
              supplier.city,
              supplier.notes,
            ].some((value) => value?.toLowerCase().includes(normalizedQuery)),
          )
        : suppliers,
    [suppliers, normalizedQuery],
  );

  return (
    <section aria-label="Fictional suppliers">
      <label className="stock-field stock-search" htmlFor="supplier-search">
        Search suppliers
        <input
          id="supplier-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      {filteredSuppliers.length === 0 && !loadError ? (
        <section className="stock-card">
          <h2>{suppliers.length === 0 ? "No fictional suppliers" : "No matches"}</h2>
          <p>
            {suppliers.length === 0
              ? "No approved demo suppliers are available."
              : "Try another supplier name, contact, phone, city, or detail."}
          </p>
        </section>
      ) : (
        <div className="party-list">
          {filteredSuppliers.map((supplier) => (
            <article className="party-card" key={supplier.id}>
              <div>
                <h2>
                  <Link href={`/suppliers/${supplier.id}`}>{supplier.name}</Link>
                </h2>
                <dl className="party-details">
                  <div><dt>Contact</dt><dd>{supplier.contact_person ?? "Not provided"}</dd></div>
                  <div><dt>Phone</dt><dd>{supplier.phone ?? "Not provided"}</dd></div>
                  <div><dt>City</dt><dd>{supplier.city ?? "Not provided"}</dd></div>
                  <div><dt>Status</dt><dd className={`party-status party-status-${supplier.status}`}>{supplier.status}</dd></div>
                </dl>
              </div>
              {canManage && (
                <details className="location-edit">
                  <summary>Edit supplier</summary>
                  <SupplierForm supplier={supplier} />
                </details>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
