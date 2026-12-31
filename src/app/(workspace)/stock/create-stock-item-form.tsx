"use client";

import { useActionState, useCallback, useEffect, useState } from "react";

import {
  createStockItem,
  type StockActionState,
} from "@/app/actions/stock";

type StockItem = {
  primary_identifier: string | null;
};

const initialState: StockActionState = {};

export function CreateStockItemForm({ items }: { items: StockItem[] }) {
  const [identifier, setIdentifier] = useState("");
  useEffect(() => {
    if (window.location.hash === "#create-part") {
      document.getElementById("part-name")?.focus();
    }
  }, []);
  const createAndResetOnSuccess = useCallback(
    async (previousState: StockActionState, formData: FormData) => {
      const result = await createStockItem(previousState, formData);
      if (result.message) {
        setIdentifier("");
      }
      return result;
    },
    [],
  );
  const [state, action, pending] = useActionState(
    createAndResetOnSuccess,
    initialState,
  );

  const normalizedIdentifier = identifier.trim().toLowerCase();
  const duplicateIdentifierExists =
    normalizedIdentifier.length > 0 &&
    items.some(
      (item) =>
        item.primary_identifier?.trim().toLowerCase() ===
        normalizedIdentifier,
    );

  return (
    <form className="stock-form" action={action}>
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
      {(duplicateIdentifierExists ||
        (state.warning &&
          state.warningIdentifier === normalizedIdentifier)) && (
        <p className="form-message form-message-warning" role="status">
          A stock item with this primary identifier already exists. You may
          still create this part.
        </p>
      )}

      <label className="stock-field" htmlFor="part-name">
        Part name
        <input
          autoComplete="off"
          id="part-name"
          name="name"
          required
          type="text"
        />
      </label>

      <label className="stock-field" htmlFor="part-primary-identifier">
        Primary identifier (optional)
        <input
          autoComplete="off"
          id="part-primary-identifier"
          name="primaryIdentifier"
          onChange={(event) => setIdentifier(event.currentTarget.value)}
          type="text"
          value={identifier}
        />
      </label>

      <label className="stock-field" htmlFor="part-selling-price">
        Default selling price (PKR, optional)
        <input
          id="part-selling-price"
          max="9999999999.99"
          min="0"
          name="sellingPrice"
          step="0.01"
          type="number"
        />
      </label>

      <label className="stock-field" htmlFor="part-notes">
        Notes (optional, maximum 500 characters)
        <textarea id="part-notes" maxLength={500} name="notes" rows={4} />
      </label>

      <p className="stock-note">
        New parts always start with quantity zero. Use Stock In to add stock.
        Leave the selling price blank until one is set.
      </p>

      <button className="button" disabled={pending} type="submit">
        {pending ? "Creating…" : "Create part"}
      </button>
    </form>
  );
}
