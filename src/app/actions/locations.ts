"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type LocationActionState = {
  error?: string;
  message?: string;
  duplicateLocations?: DuplicateLocation[];
};

export type DuplicateLocation = {
  id: number;
  label: string;
  area: string | null;
  rack: string | null;
  shelf: string | null;
  bin_box: string | null;
};

type LocationFormValues = {
  label: string;
  area: string;
  rack: string;
  shelf: string;
  binBox: string;
};

function readLocationValues(formData: FormData): LocationFormValues | null {
  const label = formData.get("label");
  const area = formData.get("area");
  const rack = formData.get("rack");
  const shelf = formData.get("shelf");
  const binBox = formData.get("binBox");

  if (
    typeof label !== "string" ||
    typeof area !== "string" ||
    typeof rack !== "string" ||
    typeof shelf !== "string" ||
    typeof binBox !== "string"
  ) {
    return null;
  }

  return {
    label: label.trim(),
    area: area.trim(),
    rack: rack.trim(),
    shelf: shelf.trim(),
    binBox: binBox.trim(),
  };
}

function validateLocationValues(
  values: LocationFormValues,
): LocationActionState | null {
  if (!values.label) {
    return { error: "A location label is required." };
  }

  const fields = [
    values.label,
    values.area,
    values.rack,
    values.shelf,
    values.binBox,
  ];
  if (fields.some((value) => Array.from(value).length > 100)) {
    return { error: "Location fields must be 100 characters or fewer." };
  }

  return null;
}

async function requireLocationEditor() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { supabase, error: "Sign in again before managing locations." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    profileError ||
    (profile?.role !== "owner_manager" &&
      profile?.role !== "warehouse_godown_staff")
  ) {
    return { supabase, error: "You are not authorized to manage locations." };
  }

  return { supabase };
}

export async function createGodownLocation(
  _previousState: LocationActionState,
  formData: FormData,
): Promise<LocationActionState> {
  const values = readLocationValues(formData);
  if (!values) {
    return { error: "Enter valid location details." };
  }

  const validationError = validateLocationValues(values);
  if (validationError) return validationError;

  const authorized = await requireLocationEditor();
  if (authorized.error) return { error: authorized.error };

  const { data, error } = await authorized.supabase.rpc(
    "create_godown_location",
    {
      p_label: values.label,
      p_area: values.area || null,
      p_rack: values.rack || null,
      p_shelf: values.shelf || null,
      p_bin_box: values.binBox || null,
    },
  );

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before managing locations." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to create locations." };
    }
    if (error.code === "22023") {
      return { error: "Check the location label and field lengths, then try again." };
    }
    return { error: "Unable to create the location. Try again." };
  }

  revalidatePath("/locations");
  revalidatePath("/stock");
  revalidatePath("/dashboard");

  const result = data as { duplicate_locations?: DuplicateLocation[] } | null;
  return {
    message: "Location created successfully.",
    duplicateLocations: result?.duplicate_locations ?? [],
  };
}

export async function editGodownLocation(
  _previousState: LocationActionState,
  formData: FormData,
  locationId: number,
): Promise<LocationActionState> {
  const values = readLocationValues(formData);
  if (!values) {
    return { error: "Enter valid location details." };
  }

  const validationError = validateLocationValues(values);
  if (validationError) return validationError;

  const authorized = await requireLocationEditor();
  if (authorized.error) return { error: authorized.error };

  const { data, error } = await authorized.supabase.rpc(
    "edit_godown_location",
    {
      p_location_id: locationId,
      p_label: values.label,
      p_area: values.area || null,
      p_rack: values.rack || null,
      p_shelf: values.shelf || null,
      p_bin_box: values.binBox || null,
    },
  );

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before managing locations." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to edit locations." };
    }
    if (error.code === "P0002") {
      return { error: "The selected location no longer exists." };
    }
    if (error.code === "22023") {
      return { error: "Check the location label and field lengths, then try again." };
    }
    return { error: "Unable to edit the location. Try again." };
  }

  revalidatePath("/locations");
  revalidatePath(`/locations/${locationId}`);
  revalidatePath("/stock");
  revalidatePath("/dashboard");

  const result = data as { duplicate_locations?: DuplicateLocation[] } | null;
  return {
    message: "Location edited successfully.",
    duplicateLocations: result?.duplicate_locations ?? [],
  };
}
