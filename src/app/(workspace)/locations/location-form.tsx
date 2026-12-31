"use client";

import { useActionState, useState } from "react";

import {
  createGodownLocation,
  editGodownLocation,
  type DuplicateLocation,
  type LocationActionState,
} from "@/app/actions/locations";

type LocationFormProps = {
  locations?: LocationRecord[];
  location?: {
    id: number;
    label: string;
    area: string | null;
    rack: string | null;
    shelf: string | null;
    bin_box: string | null;
  };
};

type LocationRecord = {
  id: number;
  label: string;
  area: string | null;
  rack: string | null;
  shelf: string | null;
  bin_box: string | null;
};

const initialState: LocationActionState = {};

export function LocationForm({ location, locations = [] }: LocationFormProps) {
  const [label, setLabel] = useState(location?.label ?? "");
  const [actionState, action, pending] = useActionState(
    location
      ? (previousState: LocationActionState, formData: FormData) =>
          editGodownLocation(previousState, formData, location.id)
      : createGodownLocation,
    initialState,
  );
  const normalizedLabel = label.trim().toLowerCase();
  const preSaveMatches = normalizedLabel
    ? locations.filter(
        (candidate) =>
          candidate.id !== location?.id &&
          candidate.label.trim().toLowerCase() === normalizedLabel,
      )
    : [];
  const savedMatches = actionState.duplicateLocations ?? [];
  const visibleMatches =
    savedMatches.length > 0
      ? savedMatches
      : preSaveMatches;

  function formatCandidate(locationMatch: LocationRecord | DuplicateLocation) {
    return `${locationMatch.label} — Area: ${locationMatch.area ?? "Not provided"}, Rack: ${locationMatch.rack ?? "Not provided"}, Shelf: ${locationMatch.shelf ?? "Not provided"}, Bin/Box: ${locationMatch.bin_box ?? "Not provided"}`;
  }

  return (
    <form className="stock-form" action={action}>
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
      {visibleMatches.length > 0 && (
        <p className="form-message form-message-warning" role="status">
          A location with the same label already exists. Saving is not blocked.
          Matching locations:
        </p>
      )}
      {visibleMatches.length > 0 && (
        <ul className="location-warning-list">
          {visibleMatches.map((match) => (
            <li key={match.id}>{formatCandidate(match)}</li>
          ))}
        </ul>
      )}

      <label className="stock-field" htmlFor={`location-label-${location?.id ?? "new"}`}>
        Location Label
        <input
          id={`location-label-${location?.id ?? "new"}`}
          name="label"
          maxLength={100}
          required
          type="text"
          value={label}
          onChange={(event) => setLabel(event.currentTarget.value)}
        />
      </label>

      {[
        { fieldLabel: "Area", fieldName: "area", initialValue: location?.area },
        { fieldLabel: "Rack", fieldName: "rack", initialValue: location?.rack },
        { fieldLabel: "Shelf", fieldName: "shelf", initialValue: location?.shelf },
        { fieldLabel: "Bin/Box", fieldName: "binBox", initialValue: location?.bin_box },
      ].map(({ fieldLabel, fieldName, initialValue }) => (
        <label
          className="stock-field"
          htmlFor={`${fieldName}-${location?.id ?? "new"}`}
          key={fieldName}
        >
          {fieldLabel}
          <input
            id={`${fieldName}-${location?.id ?? "new"}`}
            name={fieldName}
            maxLength={100}
            type="text"
            defaultValue={typeof initialValue === "string" ? initialValue : ""}
          />
        </label>
      ))}

      <button className="button" disabled={pending} type="submit">
        {pending
          ? location
            ? "Saving…"
            : "Creating…"
          : location
            ? "Save location"
            : "Create location"}
      </button>
    </form>
  );
}

