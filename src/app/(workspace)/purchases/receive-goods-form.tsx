"use client";

import { useActionState, useState } from "react";

import {
  receivePurchaseGoods,
  type PurchaseActionState,
} from "@/app/actions/purchases";

type PurchaseLine = {
  id: number;
  item_id: string;
  quantity: number;
  received_quantity: number;
  cancelled_quantity?: number;
  item_name: string;
};

type Location = {
  id: number;
  label: string;
};

const initialState: PurchaseActionState = {};

export function ReceiveGoodsForm({
  purchaseId,
  lines,
  locations,
}: {
  purchaseId: number;
  lines: PurchaseLine[];
  locations: Location[];
}) {
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const action = (
    previousState: PurchaseActionState,
    formData: FormData,
  ) => receivePurchaseGoods(purchaseId, previousState, formData);
  const [actionState, submit, pending] = useActionState(action, initialState);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const remainingLines = lines.filter(
    (line) =>
      line.quantity >
      line.received_quantity + (line.cancelled_quantity ?? 0),
  );

  if (remainingLines.length === 0) return null;

  return (
    <section className="stock-card" aria-labelledby="receive-goods-title">
      <h2 id="receive-goods-title">Receive goods</h2>
      <form className="stock-form" action={submit}>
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
        <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
        {selectedIds.size === 0 && (
          <p className="form-message" role="status">
            Select at least one purchase item to receive.
          </p>
        )}

        {remainingLines.map((line) => {
          const remaining =
            line.quantity -
            line.received_quantity -
            (line.cancelled_quantity ?? 0);
          const selected = selectedIds.has(line.id);
          return (
            <fieldset className="receive-line" key={line.id}>
              <legend>
                <label htmlFor={`receive-select-${line.id}`}>
                  <input
                    id={`receive-select-${line.id}`}
                    checked={selected}
                    type="checkbox"
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      if (!idempotencyKey) {
                        setIdempotencyKey(crypto.randomUUID());
                      }
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (checked) next.add(line.id);
                        else next.delete(line.id);
                        return next;
                      });
                    }}
                  />{" "}
                  {line.item_name}
                </label>
              </legend>
              {selected && (
                <>
                  <input name="purchaseItemId" type="hidden" value={line.id} />
                  <label className="stock-field" htmlFor={`received-${line.id}`}>
                    Received quantity (remaining {remaining})
                    <input
                      id={`received-${line.id}`}
                      name="receivedQuantity"
                      max={remaining}
                      min="1"
                      required
                      step="1"
                      type="number"
                    />
                  </label>
                  <label className="stock-field" htmlFor={`location-${line.id}`}>
                    Godown location
                    <select id={`location-${line.id}`} name="locationId" required>
                      <option value="">Select location</option>
                      {locations.map((location) => (
                        <option value={location.id} key={location.id}>
                          {location.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </fieldset>
          );
        })}

        <label className="stock-field" htmlFor="receipt-notes">
          Notes
          <textarea
            id="receipt-notes"
            name="notes"
            maxLength={1000}
            rows={3}
          />
        </label>

        <button
          className="button"
          disabled={pending || selectedIds.size === 0 || !idempotencyKey}
          type="submit"
        >
          {pending ? "Confirming receipt…" : "Confirm goods receipt"}
        </button>
      </form>
    </section>
  );
}
