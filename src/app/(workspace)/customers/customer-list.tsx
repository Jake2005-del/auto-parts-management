"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { CustomerForm } from "./customer-form";

type CustomerRecord = {
  id: number;
  name: string;
  phone: string | null;
  alternate_phone: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  status: "active" | "inactive";
};

export function CustomerList({
  customers,
  canManage,
  loadError,
}: {
  customers: CustomerRecord[];
  canManage: boolean;
  loadError: boolean;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filteredCustomers = useMemo(
    () =>
      normalizedQuery
        ? customers.filter((customer) =>
            [
              customer.name,
              customer.phone,
              customer.alternate_phone,
              customer.address,
              customer.city,
              customer.notes,
            ].some((value) => value?.toLowerCase().includes(normalizedQuery)),
          )
        : customers,
    [customers, normalizedQuery],
  );

  return (
    <section aria-label="Fictional customers">
      <label className="stock-field stock-search" htmlFor="customer-search">
        Search customers
        <input
          id="customer-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      {filteredCustomers.length === 0 && !loadError ? (
        <section className="stock-card">
          <h2>{customers.length === 0 ? "No fictional customers" : "No matches"}</h2>
          <p>
            {customers.length === 0
              ? "No approved demo customers are available."
              : "Try another customer name, phone, city, or detail."}
          </p>
        </section>
      ) : (
        <div className="party-list">
          {filteredCustomers.map((customer) => (
            <article className="party-card" key={customer.id}>
              <div>
                <h2>
                  <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
                </h2>
                <dl className="party-details">
                  <div><dt>Phone</dt><dd>{customer.phone ?? "Not provided"}</dd></div>
                  <div><dt>Alternate Phone</dt><dd>{customer.alternate_phone ?? "Not provided"}</dd></div>
                  <div><dt>City</dt><dd>{customer.city ?? "Not provided"}</dd></div>
                  <div><dt>Status</dt><dd className={`party-status party-status-${customer.status}`}>{customer.status}</dd></div>
                </dl>
              </div>
              {canManage && (
                <details className="location-edit">
                  <summary>Edit customer</summary>
                  <CustomerForm customer={customer} />
                </details>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
