"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  createSaleDraft,
  editSaleDraft,
  type SaleActionState,
} from "@/app/actions/sales";
import {
  calculateSalePreview,
  formatPkrCents,
  formatPkrPrice,
  validateSaleDraft,
  type SaleFieldErrors,
} from "@/lib/sales";

export type SaleCustomerOption = {
  id: number;
  name: string;
};

export type SaleStockOption = {
  id: string;
  variant_id: number;
  item_id: string;
  name: string;
  primary_identifier: string | null;
  quantity: number;
  selling_price: number | string | null;
  origin: string | null;
  quality: string | null;
  identifier: string | null;
};

export type SaleLineValue = {
  item_id: string;
  variant_id?: number;
  quantity: number;
};

type SaleDraftFormProps = {
  customers: SaleCustomerOption[];
  items: SaleStockOption[];
  initialCustomerId?: number | null;
  initialDiscount?: number | string;
  initialLines?: SaleLineValue[];
};

type DraftLine = {
  key: number;
  itemId: string;
  variantId: string;
  quantity: string;
};

type SaleDraftFieldsProps = SaleDraftFormProps & {
  action: (formData: FormData) => void;
  state: SaleActionState;
  pending: boolean;
};

export function CreateSaleForm(props: Omit<SaleDraftFormProps, "saleId">) {
  const [state, action, pending] = useActionState(createSaleDraft, {});
  return (
    <SaleDraftFields
      {...props}
      action={action}
      state={state}
      pending={pending}
    />
  );
}

export function EditSaleDraftForm({
  saleId,
  ...props
}: SaleDraftFormProps & { saleId: number }) {
  const [state, action, pending] = useActionState(
    (previousState: SaleActionState, formData: FormData) =>
      editSaleDraft(saleId, previousState, formData),
    {},
  );
  return (
    <SaleDraftFields
      {...props}
      action={action}
      state={state}
      pending={pending}
    />
  );
}

function SaleDraftFields({
  customers,
  items,
  initialCustomerId = null,
  initialDiscount = "0",
  initialLines = [],
  action,
  state,
  pending,
}: SaleDraftFieldsProps) {
  const nextLineKey = useRef(Math.max(initialLines.length, 1));
  const [customerId, setCustomerId] = useState(
    initialCustomerId === null ? "" : String(initialCustomerId),
  );
  const [discountAmount, setDiscountAmount] = useState(
    String(initialDiscount),
  );
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [submittedValues, setSubmittedValues] =
    useState<Record<string, string> | null>(null);
  const submissionLock = useRef(false);
  const wasPending = useRef(false);
  const [lines, setLines] = useState<DraftLine[]>(() =>
    initialLines.length
      ? initialLines.map((line, index) => ({
          key: index,
          itemId: line.item_id,
          variantId: line.variant_id ? String(line.variant_id) : "",
          quantity: String(line.quantity),
        }))
      : [{ key: 0, itemId: "", variantId: "", quantity: "1" }],
  );

  useEffect(() => {
    if (pending) {
      wasPending.current = true;
    } else if (wasPending.current) {
      submissionLock.current = false;
      wasPending.current = false;
    }
  }, [pending]);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );
  const clientFieldErrors = useMemo<SaleFieldErrors>(
    () =>
      hasSubmitted
        ? validateSaleDraft(
            customerId,
            discountAmount,
            lines,
            customers.map((customer) => String(customer.id)),
            items.map((item) => item.id),
          )
        : {},
    [customerId, customers, discountAmount, hasSubmitted, items, lines],
  );
  const preview = useMemo(
    () =>
      calculateSalePreview(
        lines.map((line) => ({
          item_id: line.variantId || line.itemId,
          quantity: Number(line.quantity),
        })),
        items,
        discountAmount,
      ),
    [discountAmount, items, lines],
  );

  function fieldErrorsFor(field: string, value: string) {
    const clientErrors = clientFieldErrors[field];
    if (clientErrors?.length) return clientErrors;
    if (submittedValues?.[field] !== value) return [];
    return state.fieldErrors?.[field] ?? [];
  }

  function updateLine(key: number, field: "itemId" | "variantId" | "quantity", value: string) {
    setLines((current) =>
      current.map((line) =>
        line.key === key ? { ...line, [field]: value } : line,
      ),
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    setHasSubmitted(true);
    const errors = validateSaleDraft(
      customerId,
      discountAmount,
      lines,
      customers.map((customer) => String(customer.id)),
      items.map((item) => item.id),
    );
    if (Object.keys(errors).length > 0) {
      event.preventDefault();
      return;
    }

    if (pending || submissionLock.current) {
      event.preventDefault();
      return;
    }

    setSubmittedValues({
      customerId,
      discountAmount,
      ...Object.fromEntries(
        lines.flatMap((line, index) => [
          [`variantId-${index}`, line.variantId],
          [`quantity-${index}`, line.quantity],
        ]),
      ),
    });
    submissionLock.current = true;
  }

  function addLine() {
    const key = nextLineKey.current;
    nextLineKey.current += 1;
    setLines((current) => [...current, { key, itemId: "", variantId: "", quantity: "1" }]);
  }

  function removeLine(key: number) {
    setLines((current) =>
      current.length > 1 ? current.filter((line) => line.key !== key) : current,
    );
  }

  return (
    <form
      action={action}
      className="stock-form purchase-form"
      noValidate
      onSubmit={handleSubmit}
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

      <div className="stock-field">
        <label htmlFor="sale-customer">Customer (optional)</label>
        <select
          aria-describedby={
            fieldErrorsFor("customerId", customerId).length
              ? "sale-customer-error"
              : undefined
          }
          aria-invalid={
            fieldErrorsFor("customerId", customerId).length > 0 || undefined
          }
          id="sale-customer"
          name="customerId"
          onChange={(event) => setCustomerId(event.currentTarget.value)}
          value={customerId}
        >
          <option value="">Walk-in customer</option>
          {customers.map((customer) => (
            <option value={customer.id} key={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
        <FieldErrors
          errors={fieldErrorsFor("customerId", customerId)}
          id="sale-customer-error"
        />
      </div>

      <div className="purchase-lines" aria-label="Sale items">
        {lines.map((line, index) => {
          const selectedItem = itemById.get(line.variantId || line.itemId);
          const partErrors = fieldErrorsFor(
            `variantId-${index}`,
            line.variantId,
          );
          const quantityErrors = fieldErrorsFor(
            `quantity-${index}`,
            line.quantity,
          );
          return (
            <fieldset className="purchase-line" key={line.key}>
              <legend>Part {index + 1}</legend>
              <div className="stock-field">
                <label htmlFor={`sale-item-${line.key}`}>Part</label>
                <select
                  aria-describedby={
                    partErrors.length
                      ? `sale-item-${line.key}-error`
                      : undefined
                  }
                  aria-invalid={partErrors.length > 0 || undefined}
                  id={`sale-item-${line.key}`}
                  name="variantId"
                  onChange={(event) => {
                    updateLine(line.key, "variantId", event.currentTarget.value);
                    updateLine(line.key, "itemId", event.currentTarget.value);
                  }}
                  required
                  value={line.variantId}
                >
                  <option value="">Select part</option>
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
                <FieldErrors
                  errors={partErrors}
                  id={`sale-item-${line.key}-error`}
                />
              </div>
              <div className="stock-field">
                <label htmlFor={`sale-quantity-${line.key}`}>Quantity</label>
                <input
                  aria-describedby={
                    quantityErrors.length
                      ? `sale-quantity-${line.key}-error`
                      : undefined
                  }
                  aria-invalid={quantityErrors.length > 0 || undefined}
                  id={`sale-quantity-${line.key}`}
                  max="2147483647"
                  min="1"
                  name="quantity"
                  onChange={(event) =>
                    updateLine(line.key, "quantity", event.currentTarget.value)
                  }
                  required
                  step="1"
                  type="number"
                  value={line.quantity}
                />
                <FieldErrors
                  errors={quantityErrors}
                  id={`sale-quantity-${line.key}-error`}
                />
              </div>
              <div className="sale-line-details">
                {selectedItem ? (
                  <p className="sale-item-meta">
                    In stock: {selectedItem.quantity}
                    <br />
                    Current price: {formatPkrPrice(selectedItem.selling_price)}
                  </p>
                ) : (
                  <p className="sale-item-meta">Select a stock item.</p>
                )}
                <button
                  className="button button-secondary"
                  disabled={lines.length === 1}
                  onClick={() => removeLine(line.key)}
                  type="button"
                >
                  Remove part
                </button>
              </div>
            </fieldset>
          );
        })}
      </div>

      {lines.length < 20 && (
        <button
          className="button button-secondary"
          onClick={addLine}
          type="button"
        >
          Add another part
        </button>
      )}

      <div className="stock-field">
        <label htmlFor="sale-discount">Discount (PKR)</label>
        <input
          aria-describedby={
            fieldErrorsFor("discountAmount", discountAmount).length
              ? "sale-discount-error"
              : undefined
          }
          aria-invalid={
            fieldErrorsFor("discountAmount", discountAmount).length > 0 ||
            undefined
          }
          id="sale-discount"
          max="9999999999.99"
          min="0"
          name="discountAmount"
          onChange={(event) => setDiscountAmount(event.currentTarget.value)}
          step="0.01"
          type="number"
          value={discountAmount}
        />
        <FieldErrors
          errors={fieldErrorsFor("discountAmount", discountAmount)}
          id="sale-discount-error"
        />
      </div>

      <section className="purchase-totals" aria-label="Draft total preview">
        <p>Subtotal: {formatPkrCents(preview.subtotalCents)}</p>
        <p>Discount: {formatPkrCents(preview.discountCents)}</p>
        <p>
          <strong>
            Estimated total: {formatPkrCents(preview.grandTotalCents)}
          </strong>
        </p>
        {preview.messages
          .filter(
            (message) =>
              message !== "Complete every part and enter a valid discount.",
          )
          .map((message) => (
            <p className="form-message form-message-warning" key={message}>
              {message}
            </p>
          ))}
        <p className="sale-item-meta">
          Final totals and prices are recalculated by the database when the sale
          is issued.
        </p>
      </section>

      <button className="button" disabled={pending} type="submit">
        {pending
          ? "Saving draft…"
          : state.message
            ? "Save draft changes"
            : "Create sale draft"}
      </button>
    </form>
  );
}

function FieldErrors({ errors, id }: { errors: string[]; id: string }) {
  if (errors.length === 0) return null;

  return (
    <p className="field-error" id={id}>
      {errors.join(" ")}
    </p>
  );
}
