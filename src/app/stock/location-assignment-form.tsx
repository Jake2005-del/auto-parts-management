"use client";

import { useActionState } from "react";

import {
  assignStockItemLocation,
  type StockActionState,
} from "@/app/actions/stock";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
  location_id: number | null;
};

type LocationRecord = {
  id: number;
  label: string;
  area: string | null;
  rack: string | null;
  shelf: string | null;
  bin_box: string | null;
};

const initialState: StockActionState = {};

function locationLabel(location: LocationRecord): string {
  const details = [location.area, location.rack, location.shelf, location.bin_box]
    .filter((value) => value)
    .join(" / ");
  return details ? `${location.label} — ${details}` : location.label;
}

export function LocationAssignmentForm({
  items,
  locations,
}: {
  items: StockItem[];
  locations: LocationRecord[];
}) {
  const [state, action, pending] = useActionState(
    assignStockItemLocation,
    initialState,
  );

  return (
    <form className="stock-form" action={action}>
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

      <label className="stock-field" htmlFor="location-stock-item">
        Stock item
        <select id="location-stock-item" name="itemId" required>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.quantity})
            </option>
          ))}
        </select>
      </label>

      <label className="stock-field" htmlFor="location-assignment">
        Primary location
        <select id="location-assignment" name="locationId" defaultValue="">
          <option value="">Unassigned</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {locationLabel(location)}
            </option>
          ))}
        </select>
      </label>

      <button className="button" disabled={pending} type="submit">
        {pending ? "Saving…" : "Save location"}
      </button>
    </form>
  );
}
