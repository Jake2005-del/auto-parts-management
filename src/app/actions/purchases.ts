"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PurchaseActionState = {
  error?: string;
  message?: string;
};

export async function createPurchase(
  _previousState: PurchaseActionState,
  formData: FormData,
): Promise<PurchaseActionState> {
  const supplierIdValue = formData.get("supplierId");
  const discountValue = formData.get("discountAmount");
  const taxValue = formData.get("taxPercent");
  const notesValue = formData.get("notes");
  const statusValue = formData.get("status");
  const variantIds = formData.getAll("variantId");
  const quantities = formData.getAll("quantity");
  const unitPrices = formData.getAll("unitPrice");

  if (
    typeof supplierIdValue !== "string" ||
    typeof discountValue !== "string" ||
    typeof taxValue !== "string" ||
    typeof notesValue !== "string" ||
    typeof statusValue !== "string"
  ) {
    return { error: "Enter valid purchase details." };
  }
  if (statusValue !== "draft" && statusValue !== "ordered") {
    return { error: "Choose Draft or Ordered status." };
  }

  const supplierId = Number(supplierIdValue);
  const discountText = discountValue.trim() || "0";
  const taxText = taxValue.trim() || "0";
  if (
    !/^\d{1,10}(?:\.\d{1,2})?$/.test(discountText) ||
    !/^\d{1,3}(?:\.\d{1,2})?$/.test(taxText)
  ) {
    return { error: "Enter a valid discount and tax with up to two decimal places." };
  }
  const discountAmount = Number(discountText);
  const taxPercent = Number(taxText);
  if (
    !Number.isSafeInteger(supplierId) ||
    supplierId <= 0 ||
    !Number.isFinite(discountAmount) ||
    discountAmount < 0 ||
    !Number.isFinite(taxPercent) ||
    taxPercent < 0 ||
    taxPercent > 100
  ) {
    return { error: "Choose a supplier and enter valid discount and tax values." };
  }

  if (
    variantIds.length === 0 ||
    variantIds.length !== quantities.length ||
    variantIds.length !== unitPrices.length
  ) {
    return { error: "Add at least one purchase item." };
  }

  const items = variantIds.map((variantId, index) => {
    const quantityText = quantities[index];
    const unitPriceText = unitPrices[index];
    const normalizedUnitPrice =
      typeof unitPriceText === "string" && unitPriceText.trim()
        ? unitPriceText.trim()
        : "";
    return {
      variant_id:
        typeof variantId === "string" ? Number(variantId) : NaN,
      quantity:
        typeof quantityText === "string" ? Number(quantityText) : NaN,
      unit_price:
        /^\d{1,10}(?:\.\d{1,2})?$/.test(normalizedUnitPrice)
          ? Number(normalizedUnitPrice)
          : NaN,
    };
  });

  if (
    items.some(
      (item) =>
        !Number.isSafeInteger(item.variant_id) ||
        item.variant_id <= 0 ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0 ||
        !Number.isFinite(item.unit_price) ||
        item.unit_price < 0,
    )
  ) {
    return { error: "Every part needs a quantity and a valid unit price." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "Sign in again before creating a purchase." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || profile?.role !== "owner") {
    return { error: "You are not authorized to create purchases." };
  }

  const { error } = await supabase.rpc("create_purchase", {
    p_supplier_id: supplierId,
    p_notes: notesValue.trim() || null,
    p_discount_amount: discountAmount,
    p_tax_percent: taxPercent,
    p_items: items,
    p_status: statusValue,
  });

  if (error) {
    if (error.code === "42501") {
      return { error: "You are not authorized to create purchases." };
    }
    if (error.code === "P0002") {
      return { error: "The selected supplier or stock item no longer exists." };
    }
    if (error.code === "22023") {
      return { error: "Check the purchase quantities, prices, discount, and tax." };
    }
    return { error: "Unable to create the purchase. Try again." };
  }

  revalidatePath("/purchases");
  revalidatePath("/dashboard");
  return { message: "Purchase created successfully." };
}

export async function receivePurchaseGoods(
  purchaseId: number,
  _previousState: PurchaseActionState,
  formData: FormData,
): Promise<PurchaseActionState> {
  const idempotencyKey = formData.get("idempotencyKey");
  const notes = formData.get("notes");
  const purchaseItemIds = formData.getAll("purchaseItemId");
  const receivedQuantities = formData.getAll("receivedQuantity");
  const locationIds = formData.getAll("locationId");

  if (
    typeof idempotencyKey !== "string" ||
    typeof notes !== "string"
  ) {
    return { error: "Enter valid receiving details." };
  }
  if (
    purchaseItemIds.length === 0 ||
    purchaseItemIds.length !== receivedQuantities.length ||
    purchaseItemIds.length !== locationIds.length
  ) {
    return { error: "Add at least one received item." };
  }

  const items = purchaseItemIds.map((purchaseItemId, index) => ({
    purchase_item_id:
      typeof purchaseItemId === "string"
        ? Number(purchaseItemId)
        : NaN,
    received_quantity:
      typeof receivedQuantities[index] === "string"
        ? Number(receivedQuantities[index])
        : NaN,
    location_id:
      typeof locationIds[index] === "string"
        ? Number(locationIds[index])
        : NaN,
  }));

  if (
    items.some(
      (item) =>
        !Number.isSafeInteger(item.purchase_item_id) ||
        item.purchase_item_id <= 0 ||
        !Number.isSafeInteger(item.received_quantity) ||
        item.received_quantity <= 0 ||
        !Number.isSafeInteger(item.location_id) ||
        item.location_id <= 0,
    )
  ) {
    return { error: "Every line needs a positive quantity and a location." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "Sign in again before receiving goods." };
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
    return { error: "You are not authorized to receive goods." };
  }

  const { data, error } = await supabase.rpc("receive_goods", {
    p_purchase_id: purchaseId,
    p_receipt_items: items,
    p_idempotency_key: idempotencyKey,
    p_notes: notes.trim() || null,
  });

  if (error) {
    if (error.code === "42501") {
      return { error: "You are not authorized to receive goods." };
    }
    if (error.code === "P0002") {
      return { error: "The purchase, item, or location no longer exists." };
    }
    if (error.code === "22023") {
      return { error: "The receiving quantity or purchase status is invalid." };
    }
    return { error: "Unable to receive goods. Try again." };
  }

  const result = data as { duplicate?: boolean } | null;
  revalidatePath("/purchases");
  revalidatePath(`/purchases/${purchaseId}`);
  revalidatePath("/stock");
  revalidatePath("/dashboard");

  return result?.duplicate
    ? { message: "This receipt was already submitted. No stock was added twice." }
    : { message: "Goods received and stock updated successfully." };
}

export async function markPurchaseOrdered(
  purchaseId: number,
  previousState: PurchaseActionState,
  formData: FormData,
): Promise<PurchaseActionState> {
  void previousState;
  void formData;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "Sign in again before ordering a purchase." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || profile?.role !== "owner") {
    return { error: "You are not authorized to order purchases." };
  }

  const { error } = await supabase.rpc("mark_purchase_ordered", {
    p_purchase_id: purchaseId,
  });
  if (error) {
    if (error.code === "42501") {
      return { error: "You are not authorized to order purchases." };
    }
    if (error.code === "22023") {
      return { error: "This purchase is no longer in draft status." };
    }
    return { error: "Unable to mark the purchase as ordered. Try again." };
  }

  revalidatePath("/purchases");
  revalidatePath(`/purchases/${purchaseId}`);
  revalidatePath("/dashboard");
  return { message: "Purchase marked as ordered. Goods receiving is now available." };
}

export async function cancelPurchase(
  purchaseId: number,
  previousState: PurchaseActionState,
  formData: FormData,
): Promise<PurchaseActionState> {
  void previousState;
  void formData;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "Sign in again before cancelling a purchase." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  let canCancelPurchase =
    !profileError && profile?.role === "owner";
  if (!profileError && profile?.role === "manager") {
    const { data, error: permissionError } = await supabase.rpc(
      "has_permission",
      { p_permission: "cancel_purchases" },
    );
    canCancelPurchase =
      !permissionError && data === true;
  }
  if (!canCancelPurchase) {
    return { error: "You are not authorized to cancel purchases." };
  }

  const { error } = await supabase.rpc("cancel_purchase", {
    p_purchase_id: purchaseId,
  });
  if (error) {
    if (error.code === "42501") {
      return { error: "You are not authorized to cancel purchases." };
    }
    if (error.code === "22023") {
      return { error: "This purchase cannot be cancelled." };
    }
    return { error: "Unable to cancel the purchase. Try again." };
  }

  revalidatePath("/purchases");
  revalidatePath(`/purchases/${purchaseId}`);
  revalidatePath("/dashboard");
  return { message: "Unreceived quantity cancelled. Received stock was preserved." };
}
