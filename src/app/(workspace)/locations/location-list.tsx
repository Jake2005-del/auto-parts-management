"use client";

import { useMemo, useState } from "react";

import { LocationForm } from "./location-form";

type LocationRecord = {
  id: number;
  label: string;
  area: string | null;
  rack: string | null;
  shelf: string | null;
  bin_box: string | null;
};

export function LocationList({
  locations,
  canEdit,
  loadError,
}: {
  locations: LocationRecord[];
  canEdit: boolean;
  loadError: boolean;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filteredLocations = useMemo(() => {
    if (!normalizedQuery) return locations;
    return locations.filter((location) =>
      [location.label, location.area, location.rack, location.shelf, location.bin_box]
        .some((value) => value?.toLowerCase().includes(normalizedQuery)),
    );
  }, [locations, normalizedQuery]);
  const hasVisibleLocations = filteredLocations.length > 0;

  return (
    <section aria-label="Fictional godown locations">
      <label className="stock-field stock-search" htmlFor="location-search">
        Search locations
        <input
          id="location-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      {!hasVisibleLocations && !loadError && (
        <section className="stock-card">
          <h2>{locations.length === 0 ? "No fictional locations" : "No matches"}</h2>
          <p>
            {locations.length === 0
              ? "No approved demo locations are available."
              : "Try another location label or detail."}
          </p>
        </section>
      )}
      {hasVisibleLocations && (
        <div className="location-list">
          {filteredLocations.map((location) => (
            <article className="location-card" key={location.id}>
              <div>
                <h2>
                  <a href={`/locations/${location.id}`}>{location.label}</a>
                </h2>
                <dl className="location-details">
                  <div><dt>Area</dt><dd>{location.area ?? "Not provided"}</dd></div>
                  <div><dt>Rack</dt><dd>{location.rack ?? "Not provided"}</dd></div>
                  <div><dt>Shelf</dt><dd>{location.shelf ?? "Not provided"}</dd></div>
                  <div><dt>Bin/Box</dt><dd>{location.bin_box ?? "Not provided"}</dd></div>
                </dl>
              </div>
              {canEdit && (
                <details className="location-edit">
                  <summary>Edit location</summary>
                  <LocationForm location={location} locations={locations} />
                </details>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
