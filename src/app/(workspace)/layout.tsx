import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";

import {
  WorkspaceShell,
  type WorkspaceRole,
} from "@/components/workspace-shell";
import { getWorkspaceContext } from "@/lib/auth/workspace-context";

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
  const { user, authError, profile, profileError } =
    await getWorkspaceContext();

  if (authError || !user) {
    redirect("/login");
  }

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
