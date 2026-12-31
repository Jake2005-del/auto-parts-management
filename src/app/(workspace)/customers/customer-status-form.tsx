"use client";

import { useActionState } from "react";

import {
  setCustomerStatus,
  type CustomerActionState,
} from "@/app/actions/customers";

const initialState: CustomerActionState = {};

export function CustomerStatusForm({
  customerId,
  status,
}: {
  customerId: number;
  status: "active" | "inactive";
}) {
  const [actionState, action, pending] = useActionState(
    (previousState: CustomerActionState, formData: FormData) =>
      setCustomerStatus(previousState, formData, customerId),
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
              ? "Deactivate this fictional customer?"
              : "Activate this fictional customer?",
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
            ? "Deactivate customer"
            : "Activate customer"}
      </button>
    </form>
  );
}
