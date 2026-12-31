"use client";

import { useActionState, useMemo, useState } from "react";

import {
  createPurchase,
  type PurchaseActionState,
} from "@/app/actions/purchases";

type Supplier = {
  id: number;
  name: string;
};

type StockItem = {
  id: number;
  item_id: string;
  name: string;
  primary_identifier: string | null;
  origin: string | null;
  quality: string | null;
  identifier: string | null;
  quantity: number;
};

const initialState: PurchaseActionState = {};

export function PurchaseForm({
  suppliers,
  items,
}: {
  suppliers: Supplier[];
  items: StockItem[];
}) {
  const [actionState, action, pending] = useActionState(createPurchase, initialState);
  const [discountAmount, setDiscountAmount] = useState("0");
  const [taxPercent, setTaxPercent] = useState("0");
  const [lineCount, setLineCount] = useState(1);

  const lineValues = useMemo(
    () => Array.from({ length: lineCount }, (_, index) => index),
    [lineCount],
  );

  return (
    <form className="stock-form purchase-form" action={action}>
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

      <label className="stock-field" htmlFor="purchase-supplier">
        Supplier
        <select id="purchase-supplier" name="supplierId" required>
          <option value="">Select supplier</option>
          {suppliers.map((supplier) => (
            <option value={supplier.id} key={supplier.id}>
              {supplier.name}
            </option>
          ))}
        </select>
      </label>

      <label className="stock-field" htmlFor="purchase-status">
        Initial status
        <select id="purchase-status" name="status" required>
          <option value="draft">Draft</option>
          <option value="ordered">Ordered</option>
        </select>
      </label>

      <div className="purchase-lines" aria-label="Purchase items">
        {lineValues.map((line) => (
          <fieldset className="purchase-line" key={line}>
            <legend>Part {line + 1}</legend>
            <label className="stock-field" htmlFor={`purchase-item-${line}`}>
              Part
              <select id={`purchase-item-${line}`} name="variantId" required>
                <option value="">Select variant</option>
                {items.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                    {item.primary_identifier
                      ? ` — ${item.primary_identifier}`
                      : ""}
                    {" — "}
                    {[item.origin, item.quality].filter(Boolean).join(" / ") ||
                      item.identifier ||
                      "Variant"}
                  </option>
                ))}
              </select>
            </label>
            <label className="stock-field" htmlFor={`purchase-quantity-${line}`}>
              Quantity
              <input
                id={`purchase-quantity-${line}`}
                name="quantity"
                min="1"
                required
                step="1"
                type="number"
              />
            </label>
            <label className="stock-field" htmlFor={`purchase-price-${line}`}>
              Unit purchase price (PKR)
              <input
                id={`purchase-price-${line}`}
                name="unitPrice"
                min="0"
                required
                step="0.01"
                type="number"
              />
            </label>
          </fieldset>
        ))}
      </div>

      {lineCount < 20 && (
        <button
          className="button button-secondary"
          onClick={() => setLineCount((count) => count + 1)}
          type="button"
        >
          Add another part
        </button>
      )}

      <div className="purchase-totals">
        <label className="stock-field" htmlFor="purchase-discount">
          Discount (PKR)
          <input
            id="purchase-discount"
            name="discountAmount"
            min="0"
            step="0.01"
            type="number"
            value={discountAmount}
            onChange={(event) => setDiscountAmount(event.currentTarget.value)}
          />
        </label>
        <label className="stock-field" htmlFor="purchase-tax">
          Tax (%)
          <input
            id="purchase-tax"
            name="taxPercent"
            max="100"
            min="0"
            step="0.01"
            type="number"
            value={taxPercent}
            onChange={(event) => setTaxPercent(event.currentTarget.value)}
          />
        </label>
      </div>

      <label className="stock-field" htmlFor="purchase-notes">
        Notes
        <textarea
          id="purchase-notes"
          name="notes"
          maxLength={1000}
          rows={3}
        />
      </label>

      <button className="button" disabled={pending} type="submit">
        {pending ? "Creating purchase…" : "Create purchase"}
      </button>
    </form>
  );
}
