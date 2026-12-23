"use client";

import { useActionState, useEffect, useState } from "react";

import {
  recordStockMovement,
  type StockActionState,
} from "@/app/actions/stock";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
};

const initialState: StockActionState = {};

export function StockForm({ items }: { items: StockItem[] }) {
  const [state, action, pending] = useActionState(
    recordStockMovement,
    initialState,
  );
  const [movementType, setMovementType] = useState("stock_in");
  useEffect(() => {
    if (window.location.hash === "#record-stock") {
      document.getElementById("stock-item")?.focus();
    }
  }, []);

  function confirmMovement(): boolean {
    if (movementType === "stock_out") {
      return window.confirm("Confirm this stock removal?");
    }
    if (movementType === "adjustment") {
      return window.confirm("Confirm this stock quantity adjustment?");
    }
    return true;
  }

  return (
    <form
      className="stock-form"
      action={action}
      onSubmit={(event) => {
        if (!confirmMovement()) {
          event.preventDefault();
        }
      }}
    >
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

      <label className="stock-field" htmlFor="stock-item">
        Stock item
        <select id="stock-item" name="itemId" required>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.quantity})
            </option>
          ))}
        </select>
      </label>

      <label className="stock-field" htmlFor="stock-movement-type">
        Movement
        <select
          id="stock-movement-type"
          name="movementType"
          onChange={(event) => setMovementType(event.currentTarget.value)}
          value={movementType}
        >
          <option value="stock_in">Stock In</option>
          <option value="stock_out">Stock Out</option>
          <option value="adjustment">Adjustment (signed delta)</option>
        </select>
      </label>

      <label className="stock-field" htmlFor="stock-quantity">
        {movementType === "adjustment"
          ? "Quantity delta (positive or negative)"
          : "Quantity"}
        <input
          id="stock-quantity"
          name="quantity"
          required
          step="1"
          type="number"
        />
      </label>

      <label className="stock-field" htmlFor="stock-reason">
        Reason
        <input
          id="stock-reason"
          name="reason"
          maxLength={240}
          required
          type="text"
        />
      </label>

      <button className="button" disabled={pending} type="submit">
        {pending ? "Recording…" : "Record movement"}
      </button>
    </form>
  );
}
