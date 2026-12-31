import Link from "next/link";
import { redirect } from "next/navigation";

import {
  BusinessSettingsForm,
  type BusinessSettingsValues,
} from "./business-settings-form";
import {
  RolePermissionManager,
  type ManagerOverviewItem,
  type PermissionAuditItem,
  type RoleOverviewItem,
} from "./role-permission-manager";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function BusinessSettingsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Unable to load business settings role.", {
      code: profileError.code,
    });
    throw new Error("Unable to verify your business settings permissions.");
  }
  if (profile?.role !== "owner") redirect("/dashboard");

  const { data: settingsData, error: settingsError } = await supabase
    .from("business_settings")
    .select(
      "shop_name, address, phone, email, currency, invoice_prefix, invoice_footer, logo_object_path, updated_at",
    )
    .eq("id", 1)
    .maybeSingle();
  if (settingsError || !settingsData) {
    console.error("Unable to load business settings.", {
      code: settingsError?.code,
    });
    throw new Error("Unable to load business settings.");
  }

  const settings = settingsData as BusinessSettingsValues & {
    updated_at: string;
  };
  let logoUrl: string | null = null;
  let logoLoadError = false;
  if (settings.logo_object_path) {
    const { data, error } = await supabase.storage
      .from("business-logos")
      .createSignedUrl(settings.logo_object_path, 3600);
    if (error) {
      console.error("Unable to create business logo URL.", {
        code: error.name,
      });
      logoLoadError = true;
    } else {
      logoUrl = data.signedUrl;
    }
  }

  const [
    { data: roleOverviewData, error: roleOverviewError },
    { data: managerOverviewData, error: managerOverviewError },
    { data: permissionAuditData, error: permissionAuditError },
  ] = await Promise.all([
    supabase.rpc("get_role_management_overview"),
    supabase.rpc("get_manager_permission_overview"),
    supabase.rpc("get_permission_audit"),
  ]);

  if (
    roleOverviewError ||
    managerOverviewError ||
    permissionAuditError
  ) {
    throw new Error("Unable to load role and permission management.");
  }

  const users = (roleOverviewData ?? []) as RoleOverviewItem[];
  const managers = (managerOverviewData ?? []) as ManagerOverviewItem[];
  const audit = (permissionAuditData ?? []) as PermissionAuditItem[];

  return (
    <main className="page">
      <section className="container">
        <div className="stock-page">
          <header className="dashboard-header">
            <div>
              <p className="eyebrow">Owner</p>
              <h1>Business settings</h1>
              <p>Manage the shop details saved on newly issued invoices.</p>
            </div>
            <Link className="button button-secondary" href="/dashboard">
              Back to dashboard
            </Link>
          </header>

          {logoLoadError && (
            <p className="form-message form-message-error" role="alert">
              The saved logo could not be loaded. Existing invoice snapshots
              have not been changed.
            </p>
          )}

          <BusinessSettingsForm
            key={settings.updated_at}
            settings={settings}
            logoUrl={logoUrl}
          />
          <RolePermissionManager
            users={users}
            managers={managers}
            audit={audit}
          />
        </div>
      </section>
    </main>
  );
}
