"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CustomerActionState = {
  error?: string;
  message?: string;
};

type CustomerFormValues = {
  name: string;
  phone: string;
  alternatePhone: string;
  address: string;
  city: string;
  notes: string;
};

function readCustomerValues(formData: FormData): CustomerFormValues | null {
  const name = formData.get("name");
  const phone = formData.get("phone");
  const alternatePhone = formData.get("alternatePhone");
  const address = formData.get("address");
  const city = formData.get("city");
  const notes = formData.get("notes");

  if (
    typeof name !== "string" ||
    typeof phone !== "string" ||
    typeof alternatePhone !== "string" ||
    typeof address !== "string" ||
    typeof city !== "string" ||
    typeof notes !== "string"
  ) {
    return null;
  }

  return {
    name: name.trim(),
    phone: phone.trim(),
    alternatePhone: alternatePhone.trim(),
    address: address.trim(),
    city: city.trim(),
    notes: notes.trim(),
  };
}

function validateCustomerValues(
  values: CustomerFormValues,
): CustomerActionState | null {
  if (!values.name) return { error: "A customer name is required." };
  if (Array.from(values.name).length > 150) {
    return { error: "Customer name must be 150 characters or fewer." };
  }
  if (
    Array.from(values.phone).length > 30 ||
    Array.from(values.alternatePhone).length > 30
  ) {
    return { error: "Phone fields must be 30 characters or fewer." };
  }
  if (Array.from(values.address).length > 500) {
    return { error: "Address must be 500 characters or fewer." };
  }
  if (Array.from(values.city).length > 100) {
    return { error: "City must be 100 characters or fewer." };
  }
  if (Array.from(values.notes).length > 500) {
    return { error: "Notes must be 500 characters or fewer." };
  }
  return null;
}

async function requireCustomerEditor() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { supabase, error: "Sign in again before managing customers." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    profileError ||
    (profile?.role !== "owner" &&
      profile?.role !== "counter_staff")
  ) {
    return { supabase, error: "You are not authorized to manage customers." };
  }

  return { supabase };
}

export async function createCustomer(
  _previousState: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  const values = readCustomerValues(formData);
  if (!values) return { error: "Enter valid customer details." };

  const validationError = validateCustomerValues(values);
  if (validationError) return validationError;

  const authorized = await requireCustomerEditor();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("create_customer", {
    p_name: values.name,
    p_phone: values.phone || null,
    p_alternate_phone: values.alternatePhone || null,
    p_address: values.address || null,
    p_city: values.city || null,
    p_notes: values.notes || null,
  });

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before managing customers." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to create customers." };
    }
    if (error.code === "22023") {
      return { error: "Check the customer details and field lengths." };
    }
    return { error: "Unable to create the customer. Try again." };
  }

  revalidatePath("/customers");
  revalidatePath("/dashboard");
  return { message: "Customer created successfully." };
}

export async function editCustomer(
  _previousState: CustomerActionState,
  formData: FormData,
  customerId: number,
): Promise<CustomerActionState> {
  const values = readCustomerValues(formData);
  if (!values) return { error: "Enter valid customer details." };

  const validationError = validateCustomerValues(values);
  if (validationError) return validationError;

  const authorized = await requireCustomerEditor();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("edit_customer", {
    p_customer_id: customerId,
    p_name: values.name,
    p_phone: values.phone || null,
    p_alternate_phone: values.alternatePhone || null,
    p_address: values.address || null,
    p_city: values.city || null,
    p_notes: values.notes || null,
  });

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before managing customers." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to edit customers." };
    }
    if (error.code === "P0002") {
      return { error: "The selected customer no longer exists." };
    }
    if (error.code === "22023") {
      return { error: "Check the customer details and field lengths." };
    }
    return { error: "Unable to edit the customer. Try again." };
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/dashboard");
  return { message: "Customer edited successfully." };
}

export async function setCustomerStatus(
  _previousState: CustomerActionState,
  formData: FormData,
  customerId: number,
): Promise<CustomerActionState> {
  const status = formData.get("status");
  if (status !== "active" && status !== "inactive") {
    return { error: "Choose a valid customer status." };
  }

  const authorized = await requireCustomerEditor();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("set_customer_status", {
    p_customer_id: customerId,
    p_status: status,
  });

  if (error) {
    if (error.code === "42501") {
      return { error: "You are not authorized to change customer status." };
    }
    if (error.code === "P0002") {
      return { error: "The selected customer no longer exists." };
    }
    return { error: "Unable to change customer status. Try again." };
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/dashboard");
  return {
    message:
      status === "active"
        ? "Customer activated successfully."
        : "Customer deactivated successfully.",
  };
}
