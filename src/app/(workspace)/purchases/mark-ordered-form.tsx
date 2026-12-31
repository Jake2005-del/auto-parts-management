"use client";

import { useActionState } from "react";

import {
  markPurchaseOrdered,
  type PurchaseActionState,
} from "@/app/actions/purchases";

const initialState: PurchaseActionState = {};

export function MarkOrderedForm({ purchaseId }: { purchaseId: number }) {
  const action = (
    previousState: PurchaseActionState,
    formData: FormData,
  ) => markPurchaseOrdered(purchaseId, previousState, formData);
  const [actionState, submit, pending] = useActionState(action, initialState);

  return (
    <form action={submit}>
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
      <button className="button" disabled={pending} type="submit">
        {pending ? "Marking ordered…" : "Mark purchase ordered"}
      </button>
    </form>
  );
}
