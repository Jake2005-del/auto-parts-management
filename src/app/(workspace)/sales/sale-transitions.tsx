"use client";

import { useActionState } from "react";

import {
  cancelSale,
  issueSale,
  type SaleActionState,
} from "@/app/actions/sales";
import { formatPkrCents } from "@/lib/sales";

const initialState: SaleActionState = {};

export function IssueSaleForm({
  saleId,
  idempotencyKey,
  totalCents,
  canIssue,
}: {
  saleId: number;
  idempotencyKey: string;
  totalCents: number;
  canIssue: boolean;
}) {
  const [state, action, pending] = useActionState(
    (previousState: SaleActionState, formData: FormData) =>
      issueSale(saleId, previousState, formData),
    initialState,
  );

  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Issue this sale for ${formatPkrCents(totalCents)} as a cash-paid invoice?`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      {state.error && (
        <p className="form-message form-message-error" role="alert">
          {state.error}
        </p>
      )}
      <input
        name="idempotencyKey"
        type="hidden"
        value={idempotencyKey}
      />
      <p>
        Review the current prices and total above. Issuing deducts stock and
        records this invoice as paid in cash.
      </p>
      <button
        className="button"
        disabled={!canIssue || pending}
        type="submit"
      >
        {pending ? "Issuing sale…" : "Confirm Sale"}
      </button>
      {!canIssue && (
        <p className="sale-item-meta">
          Resolve the draft review warnings before issuing.
        </p>
      )}
    </form>
  );
}

export function CancelSaleForm({
  saleId,
  invoiceNumber,
}: {
  saleId: number;
  invoiceNumber: string;
}) {
  const [state, action, pending] = useActionState(
    (previousState: SaleActionState, formData: FormData) =>
      cancelSale(saleId, previousState, formData),
    initialState,
  );

  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Cancel invoice ${invoiceNumber} and restore the sold quantities to stock? This does not issue a refund.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      {state.error && (
        <p className="form-message form-message-error" role="alert">
          {state.error}
        </p>
      )}
      <button
        className="button button-secondary"
        disabled={pending}
        type="submit"
      >
        {pending ? "Cancelling sale…" : "Cancel issued sale"}
      </button>
    </form>
  );
}
