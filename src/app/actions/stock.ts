"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type StockActionState = {
  error?: string;
  message?: string;
  warning?: string;
  warningIdentifier?: string;
};

export async function createStockItem(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const nameValue = formData.get("name");
  const identifierValue = formData.get("primaryIdentifier");
  const notesValue = formData.get("notes");

  if (
    typeof nameValue !== "string" ||
    typeof identifierValue !== "string" ||
    typeof notesValue !== "string"
  ) {
    return { error: "Enter the part name and valid optional details." };
  }

  const name = nameValue.trim();
  const primaryIdentifier = identifierValue.trim();
  const notes = notesValue.trim();

  if (!name) {
    return { error: "A part name is required." };
  }

  if (Array.from(notes).length > 500) {
    return { error: "Notes must be 500 characters or fewer." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Sign in again before creating a part." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    profileError ||
    (profile?.role !== "owner_manager" &&
      profile?.role !== "counter_staff")
  ) {
    return { error: "You are not authorized to create parts." };
  }

  const { data: duplicateIdentifierExists, error } = await supabase.rpc(
    "create_stock_item",
    {
      p_name: name,
      p_primary_identifier: primaryIdentifier || null,
      p_notes: notes || null,
    },
  );

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before creating a part." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to create parts." };
    }
    if (error.code === "22023") {
      return { error: "Check the part name and notes, then try again." };
    }
    return { error: "Unable to create the part. Try again." };
  }

  revalidatePath("/stock");
  revalidatePath("/dashboard");

  return duplicateIdentifierExists
    ? {
        message: "Part created with quantity zero.",
        warning:
          "A stock item with this primary identifier already exists. The new part was still created.",
        warningIdentifier: primaryIdentifier.toLowerCase(),
      }
    : { message: "Part created with quantity zero." };
}

export async function editStockItem(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const itemIdValue = formData.get("itemId");
  const nameValue = formData.get("name");
  const identifierValue = formData.get("primaryIdentifier");
  const notesValue = formData.get("notes");

  if (
    typeof itemIdValue !== "string" ||
    typeof nameValue !== "string" ||
    typeof identifierValue !== "string" ||
    typeof notesValue !== "string"
  ) {
    return { error: "Enter valid part details." };
  }

  const name = nameValue.trim();
  const primaryIdentifier = identifierValue.trim();
  const notes = notesValue.trim();

  if (!name) {
    return { error: "A part name is required." };
  }

  if (Array.from(notes).length > 500) {
    return { error: "Notes must be 500 characters or fewer." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Sign in again before editing a part." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    profileError ||
    (profile?.role !== "owner_manager" &&
      profile?.role !== "counter_staff")
  ) {
    return { error: "You are not authorized to edit parts." };
  }

  const { data, error } = await supabase.rpc("edit_stock_item", {
    p_item_id: itemIdValue,
    p_name: name,
    p_primary_identifier: primaryIdentifier || null,
    p_notes: notes || null,
  });

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before editing a part." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to edit parts." };
    }
    if (error.code === "P0002") {
      return { error: "The selected part no longer exists." };
    }
    if (error.code === "22023") {
      return { error: "Check the part name and notes, then try again." };
    }
    return { error: "Unable to edit the part. Try again." };
  }

  revalidatePath("/stock");
  revalidatePath("/dashboard");

  const result = data as {
    duplicate_identifier_exists?: boolean;
  } | null;
  const duplicateIdentifierExists =
    result?.duplicate_identifier_exists === true;

  return duplicateIdentifierExists
    ? {
        message: "Part details updated.",
        warning:
          "Another stock item uses this primary identifier. The identifier is allowed.",
        warningIdentifier: primaryIdentifier.toLowerCase(),
      }
    : { message: "Part details updated." };
}

export async function recordStockMovement(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const itemIdValue = formData.get("itemId");
  const movementTypeValue = formData.get("movementType");
  const quantityValue = formData.get("quantity");
  const reasonValue = formData.get("reason");

  if (
    typeof itemIdValue !== "string" ||
    typeof movementTypeValue !== "string" ||
    typeof quantityValue !== "string" ||
    typeof reasonValue !== "string"
  ) {
    return { error: "Enter every stock movement field." };
  }

  if (
    movementTypeValue !== "stock_in" &&
    movementTypeValue !== "stock_out" &&
    movementTypeValue !== "adjustment"
  ) {
    return { error: "Choose a valid stock movement type." };
  }

  const quantityText = quantityValue.trim();
  const quantityPattern = /^-?\d+$/;
  if (!quantityPattern.test(quantityText)) {
    return { error: "Enter a whole-number quantity." };
  }

  const quantity = Number(quantityText);
  if (!Number.isSafeInteger(quantity) || quantity === 0) {
    return { error: "Enter a non-zero whole-number quantity." };
  }

  if (movementTypeValue !== "adjustment" && quantity < 0) {
    return { error: "Stock In and Stock Out quantities must be positive." };
  }

  const reason = reasonValue.trim();
  if (!reason) {
    return { error: "A reason is required." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Sign in again before recording a stock movement." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    profileError ||
    (profile?.role !== "owner_manager" &&
      profile?.role !== "counter_staff")
  ) {
    return { error: "You are not authorized to record stock movements." };
  }

  const { error } = await supabase.rpc("record_stock_movement", {
    p_item_id: itemIdValue,
    p_movement_type: movementTypeValue,
    p_quantity: quantity,
    p_reason: reason,
  });

  if (error) {
    if (error.code === "P0002") {
      return { error: "The selected stock item no longer exists." };
    }
    if (error.code === "22023") {
      return {
        error: "Stock cannot be changed with those details or below zero.",
      };
    }
    return { error: "Unable to record the stock movement. Try again." };
  }

  revalidatePath("/stock");
  revalidatePath("/dashboard");

  return { message: "Stock movement recorded." };
}

export async function assignStockItemLocation(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const itemIdValue = formData.get("itemId");
  const locationIdValue = formData.get("locationId");

  if (
    typeof itemIdValue !== "string" ||
    typeof locationIdValue !== "string"
  ) {
    return { error: "Choose a stock item and location." };
  }

  const locationId =
    locationIdValue === "" ? null : Number(locationIdValue);
  if (
    locationId !== null &&
    (!Number.isSafeInteger(locationId) || locationId <= 0)
  ) {
    return { error: "Choose a valid location." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Sign in again before assigning locations." };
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
    return { error: "You are not authorized to assign locations." };
  }

  const { error } = await supabase.rpc("assign_stock_item_location", {
    p_item_id: itemIdValue,
    p_location_id: locationId,
  });

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before assigning locations." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to assign locations." };
    }
    if (error.code === "P0002") {
      return { error: "The selected stock item or location no longer exists." };
    }
    return { error: "Unable to assign the location. Try again." };
  }

  revalidatePath("/stock");
  revalidatePath("/locations");
  revalidatePath("/dashboard");

  return {
    message:
      locationId === null
        ? "Location unassigned successfully."
        : "Location assigned successfully.",
  };
}
