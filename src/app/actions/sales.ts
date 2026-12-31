"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { validateSaleDraft } from "@/lib/sales";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SaleActionState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  message?: string;
};

type SaleFormValues = {
  customerId: number | null;
  discountAmount: number;
  items: { variant_id: number; item_id?: string; quantity: number }[];
};

type SaleFormResult =
  | { ok: true; values: SaleFormValues }
  | { ok: false; fieldErrors: Record<string, string[]> };

type SalesRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

async function authorizeSalesAction(allowedRoles: SalesRole[]) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { supabase, error: "Sign in again before managing sales." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    profileError ||
    !allowedRoles.includes(profile?.role as SalesRole)
  ) {
    return { supabase, error: "You are not authorized to manage this sale." };
  }

  return { supabase, error: null };
}

function parseSaleForm(formData: FormData): SaleFormResult {
  const customerValue = formData.get("customerId");
  const discountValue = formData.get("discountAmount");
  const variantIds = formData.getAll("variantId");
  const quantities = formData.getAll("quantity");
  const lineCount = Math.max(variantIds.length, quantities.length, 1);
  const lines = Array.from({ length: lineCount }, (_, index) => ({
    variantId:
      typeof variantIds[index] === "string" ? variantIds[index] : null,
    quantity:
      typeof quantities[index] === "string" ? quantities[index] : null,
  }));
  const fieldErrors = validateSaleDraft(
    typeof customerValue === "string" ? customerValue : null,
    typeof discountValue === "string" ? discountValue : null,
    lines,
  );
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const customerId =
    typeof customerValue === "string" && customerValue.trim()
      ? Number(customerValue)
      : null;
  const normalizedDiscount =
    typeof discountValue === "string" ? discountValue.trim() || "0" : "0";
  const discountAmount = Number(normalizedDiscount);
  const items: SaleFormValues["items"] = lines.map((line) => ({
    variant_id: Number(line.variantId),
    quantity: Number(line.quantity),
  }));

  return {
    ok: true,
    values: { customerId, discountAmount, items },
  };
}

function saleRpcError(error: { code?: string }, operation: string) {
  if (error.code === "28000") {
    return "Sign in again before managing sales.";
  }
  if (error.code === "42501") {
    return "You are not authorized to manage this sale.";
  }
  if (error.code === "P0002") {
    return "The sale, customer, or stock item no longer exists or is unavailable.";
  }
  if (error.code === "22023") {
    return "Review the sale items, quantities, discount, stock, and current prices.";
  }
  return `Unable to ${operation}. Try again.`;
}

export async function createSaleDraft(
  _previousState: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  const parsed = parseSaleForm(formData);
  if (!parsed.ok) return { fieldErrors: parsed.fieldErrors };

  const authorized = await authorizeSalesAction([
    "owner",
    "counter_staff",
  ]);
  if (authorized.error) return { error: authorized.error };

  const { data, error } = await authorized.supabase.rpc("create_sale_draft", {
    p_customer_id: parsed.values.customerId,
    p_discount_amount: parsed.values.discountAmount,
    p_items: parsed.values.items,
  });
  if (error) return { error: saleRpcError(error, "create the draft") };

  const saleId = Number(data);
  if (!Number.isSafeInteger(saleId) || saleId <= 0) {
    return { error: "The draft was created, but its ID could not be confirmed." };
  }

  revalidatePath("/sales");
  revalidatePath(`/sales/${saleId}`);
  redirect(`/sales/${saleId}`);
}

export async function editSaleDraft(
  saleId: number,
  _previousState: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  void _previousState;
  if (!Number.isSafeInteger(saleId) || saleId <= 0) {
    return { error: "Choose a valid sale." };
  }

  const parsed = parseSaleForm(formData);
  if (!parsed.ok) return { fieldErrors: parsed.fieldErrors };

  const authorized = await authorizeSalesAction([
    "owner",
    "counter_staff",
  ]);
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("edit_sale_draft", {
    p_sale_id: saleId,
    p_customer_id: parsed.values.customerId,
    p_discount_amount: parsed.values.discountAmount,
    p_items: parsed.values.items,
  });
  if (error) return { error: saleRpcError(error, "save the draft") };

  revalidatePath("/sales");
  revalidatePath(`/sales/${saleId}`);
  return { message: "Draft saved. Review the current prices before issuing." };
}

export async function issueSale(
  saleId: number,
  _previousState: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  if (!Number.isSafeInteger(saleId) || saleId <= 0) {
    return { error: "Choose a valid sale." };
  }

  const keyValue = formData.get("idempotencyKey");
  if (
    typeof keyValue !== "string" ||
    keyValue.trim().length === 0 ||
    keyValue.trim().length > 100
  ) {
    return { error: "Unable to confirm this request safely. Reload the page and try again." };
  }

  const authorized = await authorizeSalesAction([
    "owner",
    "counter_staff",
  ]);
  if (authorized.error) return { error: authorized.error };

  const { data, error } = await authorized.supabase.rpc("issue_sale", {
    p_sale_id: saleId,
    p_idempotency_key: keyValue.trim(),
  });
  if (error) return { error: saleRpcError(error, "issue the sale") };

  const result =
    typeof data === "object" && data !== null
      ? (data as { duplicate?: unknown })
      : null;
  const wasDuplicate = result?.duplicate === true;

  revalidatePath("/sales");
  revalidatePath(`/sales/${saleId}`);
  revalidatePath("/stock");
  revalidatePath("/dashboard");
  redirect(`/sales/${saleId}?issued=${wasDuplicate ? "duplicate" : "yes"}`);
}

export async function cancelSale(
  saleId: number,
  _previousState: SaleActionState,
  _formData: FormData,
): Promise<SaleActionState> {
  void _previousState;
  void _formData;
  if (!Number.isSafeInteger(saleId) || saleId <= 0) {
    return { error: "Choose a valid sale." };
  }

  const authorized = await authorizeSalesAction(["owner", "manager"]);
  if (authorized.error) {
    return { error: "Only an Owner or authorized Manager can cancel an issued sale." };
  }

  const { data: canCancel, error: permissionError } =
    await authorized.supabase.rpc("has_permission", {
      p_permission: "cancel_sales",
    });
  if (permissionError || canCancel !== true) {
    return { error: "Only an Owner or authorized Manager can cancel an issued sale." };
  }

  const { error } = await authorized.supabase.rpc("cancel_sale", {
    p_sale_id: saleId,
  });
  if (error) return { error: saleRpcError(error, "cancel the sale") };

  revalidatePath("/sales");
  revalidatePath(`/sales/${saleId}`);
  revalidatePath("/stock");
  revalidatePath("/dashboard");
  redirect(`/sales/${saleId}?cancelled=yes`);
}
