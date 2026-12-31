"use client";

import { useActionState, useState } from "react";

import {
  editStockItem,
  type StockActionState,
} from "@/app/actions/stock";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
  primary_identifier: string | null;
  notes: string | null;
  selling_price: number | string | null;
};

const initialState: StockActionState = {};

export function EditStockItemForm({
  item,
  items,
}: {
  item: StockItem;
  items: StockItem[];
}) {
  const [identifier, setIdentifier] = useState(
    item.primary_identifier ?? "",
  );
  const [state, action, pending] = useActionState(
    editStockItem,
    initialState,
  );
  const normalizedIdentifier = identifier.trim().toLowerCase();
  const duplicateIdentifierExists =
    normalizedIdentifier.length > 0 &&
    items.some(
      (otherItem) =>
        otherItem.id !== item.id &&
        otherItem.primary_identifier?.trim().toLowerCase() ===
          normalizedIdentifier,
    );

  return (
    <form className="stock-form part-edit-form" action={action}>
      <input name="itemId" type="hidden" value={item.id} />

      {state.error && (
        <p className="form-message form-message-error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p className="form-message form-message-success" role="status">
          {state.message}
        </p>
      )}
      {state.warning && (
        <p className="form-message form-message-warning" role="status">
          {state.warning}
        </p>
      )}
      {duplicateIdentifierExists && (
        <p className="form-message form-message-warning" role="status">
          Another stock item uses this primary identifier. The identifier is allowed.
        </p>
      )}

      <label className="stock-field" htmlFor={`edit-name-${item.id}`}>
        Part name
        <input
          autoComplete="off"
          defaultValue={item.name}
          id={`edit-name-${item.id}`}
          name="name"
          required
          type="text"
        />
      </label>

      <label
        className="stock-field"
        htmlFor={`edit-primary-identifier-${item.id}`}
      >
        Primary identifier (optional)
        <input
          autoComplete="off"
          id={`edit-primary-identifier-${item.id}`}
          name="primaryIdentifier"
          onChange={(event) => setIdentifier(event.currentTarget.value)}
          type="text"
          value={identifier}
        />
      </label>

      <label
        className="stock-field"
        htmlFor={`edit-selling-price-${item.id}`}
      >
        Default selling price (PKR, optional)
        <input
          defaultValue={item.selling_price ?? ""}
          id={`edit-selling-price-${item.id}`}
          max="9999999999.99"
          min="0"
          name="sellingPrice"
          step="0.01"
          type="number"
        />
      </label>

      <label className="stock-field" htmlFor={`edit-notes-${item.id}`}>
        Notes (optional, maximum 500 characters)
        <textarea
          defaultValue={item.notes ?? ""}
          id={`edit-notes-${item.id}`}
          maxLength={500}
          name="notes"
          rows={4}
        />
      </label>

      <p className="stock-note">
        Quantity is read-only here: {item.quantity}. Use an approved stock
        movement to change it. Leave the selling price blank to unset it.
      </p>

      <button className="button" disabled={pending} type="submit">
        {pending ? "Saving…" : "Save part details"}
      </button>
    </form>
  );
}
