"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SupplierActionState = {
  error?: string;
  message?: string;
};

type SupplierFormValues = {
  name: string;
  contactPerson: string;
  phone: string;
  alternatePhone: string;
  address: string;
  city: string;
  notes: string;
};

function readSupplierValues(formData: FormData): SupplierFormValues | null {
  const name = formData.get("name");
  const contactPerson = formData.get("contactPerson");
  const phone = formData.get("phone");
  const alternatePhone = formData.get("alternatePhone");
  const address = formData.get("address");
  const city = formData.get("city");
  const notes = formData.get("notes");

  if (
    typeof name !== "string" ||
    typeof contactPerson !== "string" ||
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
    contactPerson: contactPerson.trim(),
    phone: phone.trim(),
    alternatePhone: alternatePhone.trim(),
    address: address.trim(),
    city: city.trim(),
    notes: notes.trim(),
  };
}

function validateSupplierValues(
  values: SupplierFormValues,
): SupplierActionState | null {
  if (!values.name) return { error: "A supplier name is required." };
  if (Array.from(values.name).length > 150) {
    return { error: "Supplier name must be 150 characters or fewer." };
  }
  if (Array.from(values.contactPerson).length > 150) {
    return { error: "Contact person must be 150 characters or fewer." };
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

async function requireSupplierEditor() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { supabase, error: "Sign in again before managing suppliers." };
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
    return { supabase, error: "You are not authorized to manage suppliers." };
  }

  return { supabase };
}

export async function createSupplier(
  _previousState: SupplierActionState,
  formData: FormData,
): Promise<SupplierActionState> {
  const values = readSupplierValues(formData);
  if (!values) return { error: "Enter valid supplier details." };

  const validationError = validateSupplierValues(values);
  if (validationError) return validationError;

  const authorized = await requireSupplierEditor();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("create_supplier", {
    p_name: values.name,
    p_contact_person: values.contactPerson || null,
    p_phone: values.phone || null,
    p_alternate_phone: values.alternatePhone || null,
    p_address: values.address || null,
    p_city: values.city || null,
    p_notes: values.notes || null,
  });

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before managing suppliers." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to create suppliers." };
    }
    if (error.code === "22023") {
      return { error: "Check the supplier details and field lengths." };
    }
    return { error: "Unable to create the supplier. Try again." };
  }

  revalidatePath("/suppliers");
  revalidatePath("/dashboard");
  return { message: "Supplier created successfully." };
}

export async function editSupplier(
  _previousState: SupplierActionState,
  formData: FormData,
  supplierId: number,
): Promise<SupplierActionState> {
  const values = readSupplierValues(formData);
  if (!values) return { error: "Enter valid supplier details." };

  const validationError = validateSupplierValues(values);
  if (validationError) return validationError;

  const authorized = await requireSupplierEditor();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("edit_supplier", {
    p_supplier_id: supplierId,
    p_name: values.name,
    p_contact_person: values.contactPerson || null,
    p_phone: values.phone || null,
    p_alternate_phone: values.alternatePhone || null,
    p_address: values.address || null,
    p_city: values.city || null,
    p_notes: values.notes || null,
  });

  if (error) {
    if (error.code === "28000") {
      return { error: "Sign in again before managing suppliers." };
    }
    if (error.code === "42501") {
      return { error: "You are not authorized to edit suppliers." };
    }
    if (error.code === "P0002") {
      return { error: "The selected supplier no longer exists." };
    }
    if (error.code === "22023") {
      return { error: "Check the supplier details and field lengths." };
    }
    return { error: "Unable to edit the supplier. Try again." };
  }

  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${supplierId}`);
  revalidatePath("/dashboard");
  return { message: "Supplier edited successfully." };
}

export async function setSupplierStatus(
  _previousState: SupplierActionState,
  formData: FormData,
  supplierId: number,
): Promise<SupplierActionState> {
  const status = formData.get("status");
  if (status !== "active" && status !== "inactive") {
    return { error: "Choose a valid supplier status." };
  }

  const authorized = await requireSupplierEditor();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("set_supplier_status", {
    p_supplier_id: supplierId,
    p_status: status,
  });

  if (error) {
    if (error.code === "42501") {
      return { error: "You are not authorized to change supplier status." };
    }
    if (error.code === "P0002") {
      return { error: "The selected supplier no longer exists." };
    }
    return { error: "Unable to change supplier status. Try again." };
  }

  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${supplierId}`);
  revalidatePath("/dashboard");
  return {
    message:
      status === "active"
        ? "Supplier activated successfully."
        : "Supplier deactivated successfully.",
  };
}
