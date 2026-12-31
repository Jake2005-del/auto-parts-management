"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type StockActionState = {
  error?: string;
  message?: string;
  warning?: string;
  warningIdentifier?: string;
};

function parseSellingPrice(value: FormDataEntryValue | null) {
  if (typeof value !== "string") {
    return { error: "Enter a valid selling price." } as const;
  }

  const normalizedValue = value.trim();
  if (!normalizedValue) {
    return { value: null } as const;
  }

  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(normalizedValue)) {
    return {
      error: "Enter a non-negative PKR price with up to two decimal places.",
    } as const;
  }

  return { value: Number(normalizedValue) } as const;
}

export async function createStockItem(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const nameValue = formData.get("name");
  const identifierValue = formData.get("primaryIdentifier");
  const notesValue = formData.get("notes");
  const sellingPriceResult = parseSellingPrice(formData.get("sellingPrice"));

  if (
    typeof nameValue !== "string" ||
    typeof identifierValue !== "string" ||
    typeof notesValue !== "string" ||
    "error" in sellingPriceResult
  ) {
    return {
      error:
        "error" in sellingPriceResult
          ? sellingPriceResult.error
          : "Enter the part name and valid optional details.",
    };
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
    profile?.role !== "owner"
  ) {
    return { error: "You are not authorized to create parts." };
  }

  const { data: duplicateIdentifierExists, error } = await supabase.rpc(
    "create_stock_item",
    {
      p_name: name,
      p_primary_identifier: primaryIdentifier || null,
      p_notes: notes || null,
      p_selling_price: sellingPriceResult.value,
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
      return {
        error: "Check the part name, notes, and selling price, then try again.",
      };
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
  const sellingPriceResult = parseSellingPrice(formData.get("sellingPrice"));

  if (
    typeof itemIdValue !== "string" ||
    typeof nameValue !== "string" ||
    typeof identifierValue !== "string" ||
    typeof notesValue !== "string" ||
    "error" in sellingPriceResult
  ) {
    return {
      error:
        "error" in sellingPriceResult
          ? sellingPriceResult.error
          : "Enter valid part details.",
    };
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
    profile?.role !== "owner"
  ) {
    return { error: "You are not authorized to edit parts." };
  }

  const { data, error } = await supabase.rpc("edit_stock_item", {
    p_item_id: itemIdValue,
    p_name: name,
    p_primary_identifier: primaryIdentifier || null,
    p_notes: notes || null,
    p_selling_price: sellingPriceResult.value,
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
      return {
        error: "Check the part name, notes, and selling price, then try again.",
      };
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
  const variantIdValue = formData.get("variantId");
  const movementTypeValue = formData.get("movementType");
  const quantityValue = formData.get("quantity");
  const reasonValue = formData.get("reason");

  if (
    (typeof itemIdValue !== "string" && typeof variantIdValue !== "string") ||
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

  let canRecordMovement =
    !profileError && profile?.role === "owner";

  if (!profileError && profile?.role === "manager") {
    const { data, error: permissionError } = await supabase.rpc(
      "has_permission",
      { p_permission: "manage_stock_corrections" },
    );
    canRecordMovement =
      !permissionError && data === true;
  }

  if (!canRecordMovement) {
    return { error: "You are not authorized to record stock movements." };
  }

  let error;
  if (typeof variantIdValue === "string" && variantIdValue) {
    const variantId = Number(variantIdValue);
    if (!Number.isSafeInteger(variantId) || variantId <= 0) {
      return { error: "Choose a valid stock variant." };
    }
    ({ error } = await supabase.rpc("record_stock_variant_movement", {
      p_variant_id: variantId,
      p_movement_type: movementTypeValue,
      p_quantity: quantity,
      p_reason: reason,
    }));
  } else {
    ({ error } = await supabase.rpc("record_stock_movement", {
      p_item_id: itemIdValue,
      p_movement_type: movementTypeValue,
      p_quantity: quantity,
      p_reason: reason,
    }));
  }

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
    (profile?.role !== "owner" &&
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

async function authorizeVariantPolicy(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { user: null, error: "Sign in again before managing variants." };

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return { user: null, error: "Unable to verify variant permissions." };
  }
  if (profile.role === "owner") return { user, error: null };
  if (profile.role === "manager") {
    const { data, error: permissionError } = await supabase.rpc(
      "has_permission",
      { p_permission: "manage_inventory_variant_policies" },
    );
    if (!permissionError && data === true) return { user, error: null };
  }
  return { user: null, error: "Only an Owner or authorized Manager can manage variants." };
}

function parseVariantForm(formData: FormData) {
  const itemId = formData.get("itemId");
  const variantId = formData.get("variantId");
  const origin = formData.get("origin");
  const quality = formData.get("quality");
  const identifier = formData.get("identifier");
  const purchasePrice = formData.get("purchasePrice");
  const sellingPrice = formData.get("sellingPrice");
  const locationId = formData.get("locationId");
  const returnAllowed = formData.get("returnAllowed") === "on";
  const returnDays = formData.get("returnDays");
  const warrantyAllowed = formData.get("warrantyAllowed") === "on";

  if (
    (typeof itemId !== "string" && typeof variantId !== "string") ||
    typeof origin !== "string" ||
    typeof quality !== "string" ||
    typeof identifier !== "string" ||
    typeof purchasePrice !== "string" ||
    typeof sellingPrice !== "string" ||
    typeof locationId !== "string" ||
    typeof returnDays !== "string"
  ) {
    return { ok: false as const, error: "Enter valid variant details." };
  }
  if (!origin.trim() && !quality.trim()) {
    return { ok: false as const, error: "Enter origin or quality." };
  }
  if (origin.trim().length > 100 || quality.trim().length > 100 || identifier.trim().length > 150) {
    return { ok: false as const, error: "One or more variant values is too long." };
  }

  function parseOptionalPrice(value: string) {
    if (!value.trim()) return { ok: true as const, value: null as number | null };
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value.trim())) {
      return { ok: false as const, error: "Prices must be non-negative and use up to two decimal places." };
    }
    const parsed = Number(value);
    return { ok: true as const, value: parsed };
  }

  const purchase = parseOptionalPrice(purchasePrice);
  if (!purchase.ok) return purchase;
  const selling = parseOptionalPrice(sellingPrice);
  if (!selling.ok) return selling;

  const location = locationId.trim() ? Number(locationId) : null;
  if (location !== null && (!Number.isSafeInteger(location) || location <= 0)) {
    return { ok: false as const, error: "Choose a valid godown location." };
  }
  const days = returnAllowed ? Number(returnDays) : 0;
  if (
    returnAllowed &&
    (!Number.isSafeInteger(days) || days < 1 || days > 3650)
  ) {
    return { ok: false as const, error: "Return days must be between 1 and 3650." };
  }

  return {
    ok: true as const,
    itemId: typeof itemId === "string" ? itemId : null,
    variantId: typeof variantId === "string" && variantId ? Number(variantId) : null,
    origin: origin.trim(),
    quality: quality.trim(),
    identifier: identifier.trim(),
    purchasePrice: purchase.value,
    sellingPrice: selling.value,
    location,
    returnAllowed,
    days,
    warrantyAllowed,
  };
}

export async function createStockVariant(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const parsed = parseVariantForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  if (!parsed.itemId) return { error: "Choose a stock item." };

  const supabase = await createSupabaseServerClient();
  const authorized = await authorizeVariantPolicy(supabase);
  if (authorized.error) return { error: authorized.error };

  const { error } = await supabase.rpc("create_stock_variant", {
    p_item_id: parsed.itemId,
    p_origin: parsed.origin || null,
    p_quality: parsed.quality || null,
    p_identifier: parsed.identifier || null,
    p_purchase_price: parsed.purchasePrice,
    p_selling_price: parsed.sellingPrice,
    p_location_id: parsed.location,
    p_return_allowed: parsed.returnAllowed,
    p_return_days: parsed.days,
    p_warranty_allowed: parsed.warrantyAllowed,
  });
  if (error) return { error: error.code === "42501" ? "Only an Owner or authorized Manager can manage variants." : "Unable to create the stock variant." };

  revalidatePath("/stock");
  revalidatePath("/dashboard");
  return { message: "Stock variant created." };
}

export async function updateStockVariant(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const parsed = parseVariantForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  if (!parsed.variantId) return { error: "Choose a stock variant." };

  const supabase = await createSupabaseServerClient();
  const authorized = await authorizeVariantPolicy(supabase);
  if (authorized.error) return { error: authorized.error };

  const { error } = await supabase.rpc("update_stock_variant", {
    p_variant_id: parsed.variantId,
    p_origin: parsed.origin || null,
    p_quality: parsed.quality || null,
    p_identifier: parsed.identifier || null,
    p_purchase_price: parsed.purchasePrice,
    p_selling_price: parsed.sellingPrice,
    p_location_id: parsed.location,
    p_return_allowed: parsed.returnAllowed,
    p_return_days: parsed.days,
    p_warranty_allowed: parsed.warrantyAllowed,
  });
  if (error) return { error: "Unable to update the stock variant. Check the values and permissions." };

  revalidatePath("/stock");
  revalidatePath("/dashboard");
  return { message: "Stock variant updated." };
}

export async function setStockVariantActive(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const variantIdValue = formData.get("variantId");
  const isActiveValue = formData.get("isActive");
  if (
    typeof variantIdValue !== "string" ||
    (isActiveValue !== "true" && isActiveValue !== "false")
  ) {
    return { error: "Choose a stock variant." };
  }
  const variantId = Number(variantIdValue);
  if (!Number.isSafeInteger(variantId) || variantId <= 0) {
    return { error: "Choose a valid stock variant." };
  }

  const supabase = await createSupabaseServerClient();
  const authorized = await authorizeVariantPolicy(supabase);
  if (authorized.error) return { error: authorized.error };

  const { error } = await supabase.rpc("set_stock_variant_active", {
    p_variant_id: variantId,
    p_is_active: isActiveValue === "true",
  });
  if (error?.code === "42501") {
    return { error: "Only an Owner or authorized Manager can manage variants." };
  }
  if (error?.code === "P0002") {
    return { error: "The selected stock variant no longer exists." };
  }
  if (error?.code === "22023") {
    return {
      error:
        "A default variant, a variant with stock, or a variant used by a pending purchase or draft sale cannot be deactivated.",
    };
  }
  if (error) return { error: "Unable to change the stock variant status." };

  revalidatePath("/stock");
  revalidatePath("/dashboard");
  return { message: isActiveValue === "true" ? "Variant activated." : "Variant deactivated." };
}

export async function setDefaultStockVariant(
  _previousState: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const variantIdValue = formData.get("variantId");
  if (typeof variantIdValue !== "string") return { error: "Choose a stock variant." };
  const variantId = Number(variantIdValue);
  if (!Number.isSafeInteger(variantId) || variantId <= 0) {
    return { error: "Choose a valid stock variant." };
  }

  const supabase = await createSupabaseServerClient();
  const authorized = await authorizeVariantPolicy(supabase);
  if (authorized.error) return { error: authorized.error };

  const { error } = await supabase.rpc("set_default_stock_variant", {
    p_variant_id: variantId,
  });
  if (error) return { error: "Unable to set the default variant." };

  revalidatePath("/stock");
  revalidatePath("/purchases");
  revalidatePath("/sales");
  revalidatePath("/dashboard");
  return { message: "Default compatibility variant changed." };
}
