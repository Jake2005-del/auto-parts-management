"use client";

import { useActionState } from "react";

import {
  cancelPurchase,
  type PurchaseActionState,
} from "@/app/actions/purchases";

const initialState: PurchaseActionState = {};

export function CancelPurchaseForm({ purchaseId }: { purchaseId: number }) {
  const action = (
    previousState: PurchaseActionState,
    formData: FormData,
  ) => cancelPurchase(purchaseId, previousState, formData);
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
      <button
        className="button button-secondary"
        disabled={pending}
        type="submit"
      >
        {pending ? "Cancelling…" : "Cancel unreceived quantity"}
      </button>
    </form>
  );
}
