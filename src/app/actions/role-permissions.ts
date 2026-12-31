"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type RolePermissionActionState = {
  error?: string;
  message?: string;
};

export async function setAppProfileRole(
  _previousState: RolePermissionActionState,
  formData: FormData,
): Promise<RolePermissionActionState> {
  const userId = formData.get("userId");
  const role = formData.get("role");
  const reason = formData.get("reason");

  if (
    typeof userId !== "string" ||
    !userId ||
    typeof role !== "string" ||
    typeof reason !== "string"
  ) {
    return { error: "Choose a user, role and optional reason." };
  }

  if (!["manager", "counter_staff", "warehouse_godown_staff"].includes(role)) {
    return { error: "Choose a valid assignable role." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "Sign in again before managing roles." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || profile?.role !== "owner") {
    return { error: "Only an Owner can assign roles." };
  }

  const { error } = await supabase.rpc("set_app_profile_role", {
    p_target_user_id: userId,
    p_role: role,
    p_reason: reason.trim() || null,
  });
  if (error) {
    if (error.code === "42501") {
      return { error: "Only an Owner can assign roles." };
    }
    return {
      error: "Unable to assign this role. The Owner role and current Owner account cannot be changed here.",
    };
  }

  revalidatePath("/settings");
  return { message: "Role assigned and recorded in audit history." };
}

export async function grantManagerPermission(
  _previousState: RolePermissionActionState,
  formData: FormData,
): Promise<RolePermissionActionState> {
  return updateManagerPermission(formData, "grant");
}

export async function revokeManagerPermission(
  _previousState: RolePermissionActionState,
  formData: FormData,
): Promise<RolePermissionActionState> {
  return updateManagerPermission(formData, "revoke");
}

async function updateManagerPermission(
  formData: FormData,
  action: "grant" | "revoke",
): Promise<RolePermissionActionState> {
  const managerUserId = formData.get("managerUserId");
  const permission = formData.get("permission");
  const reason = formData.get("reason");

  if (
    typeof managerUserId !== "string" ||
    !managerUserId ||
    typeof permission !== "string" ||
    !permission ||
    typeof reason !== "string"
  ) {
    return { error: "Choose a Manager, permission and optional reason." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "Sign in again before managing permissions." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || profile?.role !== "owner") {
    return { error: "Only an Owner can change Manager permissions." };
  }

  const rpcName =
    action === "grant"
      ? "grant_manager_permission"
      : "revoke_manager_permission";
  const { error } = await supabase.rpc(rpcName, {
    p_manager_user_id: managerUserId,
    p_permission: permission,
    p_reason: reason.trim() || null,
  });
  if (error) {
    if (error.code === "42501") {
      return { error: "Only an Owner can change Manager permissions." };
    }
    if (error.code === "22023") {
      return {
        error:
          "Check that the selected user is a Manager and the permission is valid.",
      };
    }
    return { error: "Unable to update this Manager permission." };
  }

  revalidatePath("/settings");
  return {
    message:
      action === "grant"
        ? "Manager permission granted and recorded."
        : "Manager permission revoked immediately and recorded.",
  };
}
