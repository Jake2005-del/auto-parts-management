import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LocationForm } from "./location-form";
import { LocationList } from "./location-list";

type ProfileRole =
  | "owner_manager"
  | "counter_staff"
  | "warehouse_godown_staff";

export default function LocationsPage() {
  return (
    <main className="page">
      <section className="container">
        <Suspense fallback={<p>Loading godown locations…</p>}>
          <AuthenticatedLocations />
        </Suspense>
      </section>
    </main>
  );
}

async function AuthenticatedLocations() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = profile?.role as ProfileRole | undefined;
  if (!role) {
    return (
      <>
        <p className="eyebrow">Fictional sample data</p>
        <h1>Godown Locations</h1>
        <p className="form-message" role="status">
          Your account has no approved demo role. Ask the project maintainer
          to provision one.
        </p>
        <Link className="button button-secondary" href="/dashboard">
          Back to dashboard
        </Link>
      </>
    );
  }

  const { data: locationsData, error: locationsError } = await supabase
    .from("godown_locations")
    .select("id, label, area, rack, shelf, bin_box")
    .eq("is_fictional", true)
    .order("label")
    .order("id");

  const locations = locationsData ?? [];
  const canEdit =
    role === "owner_manager" || role === "warehouse_godown_staff";

  return (
    <div className="stock-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Fictional sample data</p>
          <h1>Godown Locations</h1>
        </div>
        <Link className="button button-secondary" href="/dashboard">
          Back to dashboard
        </Link>
      </header>

      {locationsError && (
        <p className="form-message form-message-error" role="alert">
          Unable to load locations. Please try again.
        </p>
      )}

      {canEdit && (
        <section className="stock-card" aria-labelledby="create-location-title">
          <h2 id="create-location-title">Create location</h2>
          <LocationForm locations={locations} />
        </section>
      )}

      <LocationList
        locations={locations}
        canEdit={canEdit}
        loadError={Boolean(locationsError)}
      />
    </div>
  );
}
