"use client";

import { useActionState } from "react";

import {
  setSupplierStatus,
  type SupplierActionState,
} from "@/app/actions/suppliers";

const initialState: SupplierActionState = {};

export function SupplierStatusForm({
  supplierId,
  status,
}: {
  supplierId: number;
  status: "active" | "inactive";
}) {
  const [actionState, action, pending] = useActionState(
    (previousState: SupplierActionState, formData: FormData) =>
      setSupplierStatus(previousState, formData, supplierId),
    initialState,
  );

  return (
    <form
      className="party-status-form"
      action={action}
      onSubmit={(event) => {
        if (
          !window.confirm(
            status === "active"
              ? "Deactivate this fictional supplier?"
              : "Activate this fictional supplier?",
          )
        ) {
          event.preventDefault();
        }
      }}
    >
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
      <input name="status" type="hidden" value={status === "active" ? "inactive" : "active"} />
      <button
        className={status === "active" ? "button button-secondary" : "button"}
        disabled={pending}
        type="submit"
        >
        {pending
          ? "Updating…"
          : status === "active"
            ? "Deactivate supplier"
            : "Activate supplier"}
      </button>
    </form>
  );
}
