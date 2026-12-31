"use client";

import { useActionState } from "react";

import {
  createCustomer,
  editCustomer,
  type CustomerActionState,
} from "@/app/actions/customers";

type CustomerRecord = {
  id: number;
  name: string;
  phone: string | null;
  alternate_phone: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
};

const initialState: CustomerActionState = {};

export function CustomerForm({
  customer,
}: {
  customer?: CustomerRecord;
}) {
  const [actionState, action, pending] = useActionState(
    customer
      ? (previousState: CustomerActionState, formData: FormData) =>
          editCustomer(previousState, formData, customer.id)
      : createCustomer,
    initialState,
  );

  return (
    <form className="stock-form" action={action}>
      {actionState.error && (
        <p className="form-message form-message-error" role="alert">
          {actionState.error}
        </p>
      )}
      {actionState.message && (
        <p className="form-message form-message-success" role="status">
          {actionState.message}
        </p>
      )}

      <label className="stock-field" htmlFor={`customer-name-${customer?.id ?? "new"}`}>
        Customer Name
        <input
          id={`customer-name-${customer?.id ?? "new"}`}
          name="name"
          maxLength={150}
          required
          type="text"
          defaultValue={customer?.name ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`customer-phone-${customer?.id ?? "new"}`}>
        Phone
        <input
          id={`customer-phone-${customer?.id ?? "new"}`}
          name="phone"
          maxLength={30}
          type="tel"
          defaultValue={customer?.phone ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`customer-alternate-phone-${customer?.id ?? "new"}`}>
        Alternate Phone
        <input
          id={`customer-alternate-phone-${customer?.id ?? "new"}`}
          name="alternatePhone"
          maxLength={30}
          type="tel"
          defaultValue={customer?.alternate_phone ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`customer-address-${customer?.id ?? "new"}`}>
        Address
        <textarea
          id={`customer-address-${customer?.id ?? "new"}`}
          name="address"
          maxLength={500}
          rows={3}
          defaultValue={customer?.address ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`customer-city-${customer?.id ?? "new"}`}>
        City
        <input
          id={`customer-city-${customer?.id ?? "new"}`}
          name="city"
          maxLength={100}
          type="text"
          defaultValue={customer?.city ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`customer-notes-${customer?.id ?? "new"}`}>
        Notes
        <textarea
          id={`customer-notes-${customer?.id ?? "new"}`}
          name="notes"
          maxLength={500}
          rows={3}
          defaultValue={customer?.notes ?? ""}
        />
      </label>

      <button className="button" disabled={pending} type="submit">
        {pending
          ? customer
            ? "Saving…"
            : "Creating…"
          : customer
            ? "Save customer"
            : "Create customer"}
      </button>
    </form>
  );
}
