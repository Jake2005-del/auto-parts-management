import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getWorkspaceContext } from "@/lib/auth/workspace-context";
import { LocationDetails } from "../location-details";

export default async function LocationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading location…</p>}>
          <AuthenticatedLocationDetail params={params} />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedLocationDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: locationId } = await params;
  const { supabase, user, authError: error, profile } =
    await getWorkspaceContext();

  if (error || !user) {
    redirect("/login");
  }

  if (!profile?.role) {
    redirect("/dashboard");
  }

  const numericLocationId = Number(locationId);
  if (!Number.isSafeInteger(numericLocationId) || numericLocationId <= 0) {
    redirect("/locations");
  }

  const { data: location, error: locationError } = await supabase
    .from("godown_locations")
    .select("id, label, area, rack, shelf, bin_box")
    .eq("id", numericLocationId)
    .eq("is_fictional", true)
    .maybeSingle();

  if (locationError) {
    return (
      <p className="form-message form-message-error" role="alert">
        Unable to load this location. Please try again.
      </p>
    );
  }

  if (!location) {
    return (
      <>
        <p className="eyebrow">Fictional sample data</p>
        <h1>Location not found</h1>
        <Link className="button button-secondary" href="/locations">
          Back to locations
        </Link>
      </>
    );
  }

  const { data: itemsData, error: itemsError } = await supabase
    .from("stock_items")
    .select("id, name, quantity, primary_identifier")
    .eq("location_id", numericLocationId)
    .eq("is_fictional", true)
    .order("name");

  return (
    <div className="stock-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Fictional sample data</p>
          <h1>{location.label}</h1>
        </div>
        <Link className="button button-secondary" href="/locations">
          Back to locations
        </Link>
      </header>

      <section className="stock-card">
        <h2>Location details</h2>
        <dl className="location-details">
          <div><dt>Area</dt><dd>{location.area ?? "Not provided"}</dd></div>
          <div><dt>Rack</dt><dd>{location.rack ?? "Not provided"}</dd></div>
          <div><dt>Shelf</dt><dd>{location.shelf ?? "Not provided"}</dd></div>
          <div><dt>Bin/Box</dt><dd>{location.bin_box ?? "Not provided"}</dd></div>
        </dl>
      </section>

      <section className="stock-card" aria-labelledby="assigned-parts-title">
        <h2 id="assigned-parts-title">Assigned parts</h2>
        {itemsError ? (
          <p className="form-message form-message-error" role="alert">
            Unable to load assigned parts. Please try again.
          </p>
        ) : (
          <LocationDetails items={itemsData ?? []} />
        )}
      </section>
    </div>
  );
}
