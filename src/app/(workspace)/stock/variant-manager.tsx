"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  createStockVariant,
  setDefaultStockVariant,
  setStockVariantActive,
  updateStockVariant,
  type StockActionState,
} from "@/app/actions/stock";

export type StockVariant = {
  id: number;
  item_id: string;
  origin: string | null;
  quality: string | null;
  identifier: string | null;
  quantity: number;
  purchase_price: number | string | null;
  selling_price: number | string | null;
  location_id: number | null;
  is_active: boolean;
  is_default: boolean;
  return_allowed: boolean;
  return_days: number;
  warranty_allowed: boolean;
};

export type VariantPolicyHistory = {
  id: number;
  variant_id: number;
  action: "created" | "updated" | "activated" | "deactivated";
  previous_return_allowed: boolean | null;
  previous_return_days: number | null;
  previous_warranty_allowed: boolean | null;
  new_return_allowed: boolean;
  new_return_days: number;
  new_warranty_allowed: boolean;
  changed_by: string;
  changed_at: string;
};

type StockItem = {
  id: string;
  name: string;
};

type Location = {
  id: number;
  label: string;
};

const initialState: StockActionState = {};

export function VariantManager({
  items,
  variants,
  locations,
  canManage,
  policyHistory,
}: {
  items: StockItem[];
  variants: StockVariant[];
  locations: Location[];
  canManage: boolean;
  policyHistory: VariantPolicyHistory[];
}) {
  return (
    <section className="stock-card" aria-labelledby="variants-title">
      <h2 id="variants-title">Inventory variants</h2>
      {canManage && (
        <details className="part-edit">
          <summary>Create variant</summary>
          <CreateVariantForm items={items} locations={locations} />
        </details>
      )}
      {variants.length === 0 ? (
        <p>No variants are available.</p>
      ) : (
        <div className="stock-table-wrap">
          <table className="stock-table variant-table">
            <thead>
              <tr>
                <th scope="col">Part / Variant</th>
                <th scope="col">Identifier</th>
                <th className="variant-table-numeric" scope="col">Quantity</th>
                <th className="variant-table-numeric" scope="col">Purchase Price</th>
                <th className="variant-table-numeric" scope="col">Selling Price</th>
                <th scope="col">Godown Location</th>
                <th scope="col">Return / Warranty Policies</th>
                {canManage && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {variants.map((variant) => {
                const item = items.find((candidate) => candidate.id === variant.item_id);
                const variantName =
                  [variant.origin, variant.quality].filter(Boolean).join(" / ") ||
                  "Unspecified variant";
                const location =
                  locations.find((candidate) => candidate.id === variant.location_id)?.label ??
                  "Unassigned";
                return (
                  <tr key={variant.id}>
                    <td className="variant-part-cell">
                      <strong>{item?.name ?? "Stock item"}</strong>
                      <span>{variantName}</span>
                      <div className="variant-status-badges">
                        {variant.is_default && <span className="variant-status-badge">Default</span>}
                        {!variant.is_active && (
                          <span className="variant-status-badge variant-status-inactive">Inactive</span>
                        )}
                      </div>
                    </td>
                    <td className="variant-identifier">{variant.identifier || "Not provided"}</td>
                    <td className="variant-table-numeric">{formatQuantity(variant.quantity)}</td>
                    <td className="variant-table-numeric">{formatPrice(variant.purchase_price)}</td>
                    <td className="variant-table-numeric">{formatPrice(variant.selling_price)}</td>
                    <td>{location}</td>
                    <td>
                      <div className="variant-policy-list">
                        <span
                          className={`variant-policy-chip${variant.return_allowed ? " is-enabled" : ""}`}
                        >
                          {variant.return_allowed
                            ? `Returns · ${variant.return_days}d`
                            : "No returns"}
                        </span>
                        <span
                          className={`variant-policy-chip${variant.warranty_allowed ? " is-enabled" : ""}`}
                        >
                          {variant.warranty_allowed ? "Warranty" : "No warranty"}
                        </span>
                      </div>
                    </td>
                    {canManage && (
                      <td>
                        <EditVariantForm
                          history={policyHistory}
                          itemName={item?.name ?? "Stock item"}
                          locations={locations}
                          variant={variant}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function CreateVariantForm({
  items,
  locations,
}: {
  items: StockItem[];
  locations: Location[];
}) {
  const [state, action, pending] = useActionState(createStockVariant, initialState);
  return (
    <VariantFields
      action={action}
      items={items}
      locations={locations}
      pending={pending}
      state={state}
    />
  );
}

function EditVariantForm({
  variant,
  locations,
  history,
  itemName,
}: {
  variant: StockVariant;
  locations: Location[];
  history: VariantPolicyHistory[];
  itemName: string;
}) {
  const [statusState, statusAction, statusPending] = useActionState(setStockVariantActive, initialState);
  const [defaultState, defaultAction, defaultPending] = useActionState(setDefaultStockVariant, initialState);
  const [isEditing, setIsEditing] = useState(false);
  const hasPolicyHistory = history.some((entry) => entry.variant_id === variant.id);

  return (
    <div className="variant-row-actions">
      <button
        aria-label={`Edit variant for ${itemName}`}
        className="button button-secondary"
        onClick={() => setIsEditing(true)}
        type="button"
      >
        Edit
      </button>
      {isEditing && (
        <EditVariantDialog
          variant={variant}
          locations={locations}
          onClose={() => setIsEditing(false)}
        />
      )}
      {(!variant.is_default || hasPolicyHistory) && (
        <details className="variant-overflow">
          <summary aria-label={`More actions for ${itemName}`} title={`More actions for ${itemName}`}>
            <span aria-hidden="true">⋮</span>
          </summary>
          <div className="variant-overflow-panel">
            {!variant.is_default && (
              <div className="variant-overflow-actions">
                <form action={statusAction} className="stock-form">
                  <input name="variantId" type="hidden" value={variant.id} />
                  <input name="isActive" type="hidden" value={variant.is_active ? "false" : "true"} />
                  {statusState.error && <p className="form-message form-message-error">{statusState.error}</p>}
                  {statusState.message && <p className="form-message form-message-success">{statusState.message}</p>}
                  <button className="button button-secondary" disabled={statusPending} type="submit">
                    {statusPending
                      ? "Updating…"
                      : variant.is_active
                        ? "Deactivate variant"
                        : "Activate variant"}
                  </button>
                </form>
                {variant.is_active && (
                  <form action={defaultAction} className="stock-form">
                    <input name="variantId" type="hidden" value={variant.id} />
                    {defaultState.error && <p className="form-message form-message-error">{defaultState.error}</p>}
                    {defaultState.message && <p className="form-message form-message-success">{defaultState.message}</p>}
                    <button className="button button-secondary" disabled={defaultPending} type="submit">
                      {defaultPending ? "Changing…" : "Set as legacy default"}
                    </button>
                  </form>
                )}
              </div>
            )}
            <PolicyHistory variantId={variant.id} history={history} />
          </div>
        </details>
      )}
    </div>
  );
}

function EditVariantDialog({
  variant,
  locations,
  onClose,
}: {
  variant: StockVariant;
  locations: Location[];
  onClose: () => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(updateStockVariant, initialState);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (state.message) {
      dialogRef.current?.close();
      router.refresh();
    }
  }, [router, state.message]);

  return (
    <dialog
      aria-describedby={`variant-dialog-description-${variant.id}`}
      aria-labelledby={`variant-dialog-title-${variant.id}`}
      className="variant-dialog"
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClick={(event) => {
        if (!pending && event.target === event.currentTarget) {
          dialogRef.current?.close();
        }
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className="variant-dialog-header">
        <div>
          <h2 id={`variant-dialog-title-${variant.id}`}>Edit inventory variant</h2>
          <p id={`variant-dialog-description-${variant.id}`}>
            Update variant details and policies. Changes apply when saved.
          </p>
        </div>
        <button
          aria-label="Close edit variant dialog"
          className="variant-dialog-close"
          disabled={pending}
          onClick={() => dialogRef.current?.close()}
          type="button"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <VariantFields
        action={action}
        locations={locations}
        onCancel={() => dialogRef.current?.close()}
        pending={pending}
        state={state}
        variant={variant}
      />
    </dialog>
  );
}

function VariantFields({
  action,
  state,
  pending,
  items,
  locations,
  variant,
  onCancel,
}: {
  action: (formData: FormData) => void;
  state: StockActionState;
  pending: boolean;
  items?: StockItem[];
  locations: Location[];
  variant?: StockVariant;
  onCancel?: () => void;
}) {
  const [returnAllowed, setReturnAllowed] = useState(variant?.return_allowed ?? false);
  return (
    <form
      action={action}
      className={`stock-form part-edit-form${variant ? " variant-edit-form" : ""}`}
    >
      {state.error && <p className="form-message form-message-error">{state.error}</p>}
      {state.message && <p className="form-message form-message-success">{state.message}</p>}
      {variant ? (
        <input name="variantId" type="hidden" value={variant.id} />
      ) : (
        <label className="stock-field" htmlFor="variant-item">
          Part
          <select id="variant-item" name="itemId" required>
            <option value="">Select part</option>
            {(items ?? []).map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
      )}
      <div className="variant-field-pair">
        <label className="stock-field" htmlFor={`variant-origin-${variant?.id ?? "new"}`}>
          Origin
          <input id={`variant-origin-${variant?.id ?? "new"}`} name="origin" defaultValue={variant?.origin ?? ""} maxLength={100} />
        </label>
        <label className="stock-field" htmlFor={`variant-quality-${variant?.id ?? "new"}`}>
          Quality
          <input id={`variant-quality-${variant?.id ?? "new"}`} name="quality" defaultValue={variant?.quality ?? ""} maxLength={100} />
        </label>
      </div>
      <label className="stock-field variant-field-full" htmlFor={`variant-id-${variant?.id ?? "new"}`}>
        Variant identifier
        <input id={`variant-id-${variant?.id ?? "new"}`} name="identifier" defaultValue={variant?.identifier ?? ""} maxLength={150} />
      </label>
      <div className="variant-field-pair">
        <label className="stock-field" htmlFor={`variant-purchase-${variant?.id ?? "new"}`}>
          Purchase price (PKR)
          <input id={`variant-purchase-${variant?.id ?? "new"}`} name="purchasePrice" min="0" step="0.01" type="number" defaultValue={variant?.purchase_price ?? ""} />
        </label>
        <label className="stock-field" htmlFor={`variant-selling-${variant?.id ?? "new"}`}>
          Selling price (PKR)
          <input id={`variant-selling-${variant?.id ?? "new"}`} name="sellingPrice" min="0" step="0.01" type="number" defaultValue={variant?.selling_price ?? ""} />
        </label>
      </div>
      <label className="stock-field variant-field-full" htmlFor={`variant-location-${variant?.id ?? "new"}`}>
        Godown location
        <select id={`variant-location-${variant?.id ?? "new"}`} name="locationId" defaultValue={variant?.location_id ? String(variant.location_id) : ""}>
          <option value="">Unassigned</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>{location.label}</option>
          ))}
        </select>
      </label>
      <div className="variant-policy-fields">
        <label
          className="variant-checkbox-field"
          htmlFor={`variant-return-${variant?.id ?? "new"}`}
        >
          <input
            id={`variant-return-${variant?.id ?? "new"}`}
            checked={returnAllowed}
            name="returnAllowed"
            onChange={(event) => setReturnAllowed(event.currentTarget.checked)}
            type="checkbox"
          />
          <span>Returns allowed</span>
        </label>
        <label
          className="variant-checkbox-field"
          htmlFor={`variant-warranty-${variant?.id ?? "new"}`}
        >
          <input
            id={`variant-warranty-${variant?.id ?? "new"}`}
            defaultChecked={variant?.warranty_allowed ?? false}
            name="warrantyAllowed"
            type="checkbox"
          />
          <span>Warranty allowed</span>
        </label>
        {returnAllowed && (
          <label className="stock-field" htmlFor={`variant-return-days-${variant?.id ?? "new"}`}>
            Return window (days)
            <input id={`variant-return-days-${variant?.id ?? "new"}`} name="returnDays" min="1" max="3650" step="1" type="number" defaultValue={variant?.return_days && variant.return_days > 0 ? variant.return_days : 7} />
          </label>
        )}
        {!returnAllowed && <input name="returnDays" type="hidden" value="0" />}
      </div>
      <div className="variant-form-actions">
        {onCancel && (
          <button
            className="button button-secondary"
            disabled={pending}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
        )}
        <button className="button" disabled={pending} type="submit">
          {pending ? "Saving…" : variant ? "Save Changes" : "Create variant"}
        </button>
      </div>
    </form>
  );
}

const priceFormatter = new Intl.NumberFormat("en-PK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatPrice(value: number | string | null) {
  return value === null ? "Not set" : `PKR ${priceFormatter.format(Number(value))}`;
}

function formatQuantity(value: number) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(value);
}

function PolicyHistory({
  variantId,
  history,
}: {
  variantId: number;
  history: VariantPolicyHistory[];
}) {
  const entries = history.filter((entry) => entry.variant_id === variantId);
  if (entries.length === 0) return null;

  return (
    <details className="variant-policy-history">
      <summary>Policy history</summary>
      <ol className="movement-list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <strong>{formatPolicyAction(entry.action)}</strong>
            <span>
              Returns: {formatReturnPolicy(
                entry.previous_return_allowed,
                entry.previous_return_days,
              )}{" "}
              to {formatReturnPolicy(
                entry.new_return_allowed,
                entry.new_return_days,
              )}
              <br />
              Warranty: {formatWarrantyPolicy(entry.previous_warranty_allowed)}{" "}
              to {formatWarrantyPolicy(entry.new_warranty_allowed)}
              <br />
              User ID: {entry.changed_by}
            </span>
            <time dateTime={entry.changed_at}>
              {new Intl.DateTimeFormat("en-PK", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Karachi",
              }).format(new Date(entry.changed_at))}
            </time>
          </li>
        ))}
      </ol>
    </details>
  );
}

function formatReturnPolicy(allowed: boolean | null, days: number | null) {
  if (allowed === null) return "Not recorded";
  return allowed ? `${days ?? 0} day(s)` : "Not allowed";
}

function formatWarrantyPolicy(allowed: boolean | null) {
  if (allowed === null) return "Not recorded";
  return allowed ? "Allowed" : "Not allowed";
}

function formatPolicyAction(action: VariantPolicyHistory["action"]) {
  if (action === "created") return "Policy created";
  if (action === "activated") return "Variant activated";
  if (action === "deactivated") return "Variant deactivated";
  return "Policy updated";
}
