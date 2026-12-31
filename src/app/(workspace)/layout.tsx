import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";

import {
  WorkspaceShell,
  type WorkspaceRole,
} from "@/components/workspace-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const workspaceRoles: WorkspaceRole[] = [
  "owner",
  "manager",
  "counter_staff",
  "warehouse_godown_staff",
];

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <main className="workspace-loading">
          Loading your workspace…
        </main>
      }
    >
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}

async function AuthenticatedWorkspace({
  children,
}: {
  children: ReactNode;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Unable to load workspace role.", {
      code: profileError.code,
    });
    throw new Error("Unable to load your workspace permissions.");
  }

  const role =
    workspaceRoles.find((candidate) => candidate === profile?.role) ?? null;

  return (
    <WorkspaceShell role={role}>
      {children}
    </WorkspaceShell>
  );
}
