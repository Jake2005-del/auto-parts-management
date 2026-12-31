"use client";

import { useActionState } from "react";

import {
  createSupplier,
  editSupplier,
  type SupplierActionState,
} from "@/app/actions/suppliers";

type SupplierRecord = {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  alternate_phone: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
};

const initialState: SupplierActionState = {};

export function SupplierForm({
  supplier,
}: {
  supplier?: SupplierRecord;
}) {
  const [actionState, action, pending] = useActionState(
    supplier
      ? (previousState: SupplierActionState, formData: FormData) =>
          editSupplier(previousState, formData, supplier.id)
      : createSupplier,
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

      <label className="stock-field" htmlFor={`supplier-name-${supplier?.id ?? "new"}`}>
        Supplier Name
        <input
          id={`supplier-name-${supplier?.id ?? "new"}`}
          name="name"
          maxLength={150}
          required
          type="text"
          defaultValue={supplier?.name ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`supplier-contact-${supplier?.id ?? "new"}`}>
        Contact Person
        <input
          id={`supplier-contact-${supplier?.id ?? "new"}`}
          name="contactPerson"
          maxLength={150}
          type="text"
          defaultValue={supplier?.contact_person ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`supplier-phone-${supplier?.id ?? "new"}`}>
        Phone
        <input
          id={`supplier-phone-${supplier?.id ?? "new"}`}
          name="phone"
          maxLength={30}
          type="tel"
          defaultValue={supplier?.phone ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`supplier-alternate-phone-${supplier?.id ?? "new"}`}>
        Alternate Phone
        <input
          id={`supplier-alternate-phone-${supplier?.id ?? "new"}`}
          name="alternatePhone"
          maxLength={30}
          type="tel"
          defaultValue={supplier?.alternate_phone ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`supplier-address-${supplier?.id ?? "new"}`}>
        Address
        <textarea
          id={`supplier-address-${supplier?.id ?? "new"}`}
          name="address"
          maxLength={500}
          rows={3}
          defaultValue={supplier?.address ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`supplier-city-${supplier?.id ?? "new"}`}>
        City
        <input
          id={`supplier-city-${supplier?.id ?? "new"}`}
          name="city"
          maxLength={100}
          type="text"
          defaultValue={supplier?.city ?? ""}
        />
      </label>
      <label className="stock-field" htmlFor={`supplier-notes-${supplier?.id ?? "new"}`}>
        Notes
        <textarea
          id={`supplier-notes-${supplier?.id ?? "new"}`}
          name="notes"
          maxLength={500}
          rows={3}
          defaultValue={supplier?.notes ?? ""}
        />
      </label>

      <button className="button" disabled={pending} type="submit">
        {pending
          ? supplier
            ? "Saving…"
            : "Creating…"
          : supplier
            ? "Save supplier"
            : "Create supplier"}
      </button>
    </form>
  );
}
