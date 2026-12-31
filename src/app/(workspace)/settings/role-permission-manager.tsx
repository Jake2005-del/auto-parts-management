"use client";

import { useActionState } from "react";

import {
  grantManagerPermission,
  revokeManagerPermission,
  setAppProfileRole,
  type RolePermissionActionState,
} from "@/app/actions/role-permissions";

export type RoleOverviewItem = {
  user_id: string;
  email: string | null;
  role: string | null;
};

export type ManagerOverviewItem = {
  user_id: string;
  email: string | null;
  role: "manager";
  permissions: string[];
};

export type PermissionAuditItem = {
  id: number;
  manager_user_id: string;
  manager_email: string | null;
  permission: string;
  action: "granted" | "revoked";
  reason: string | null;
  performed_by: string;
  performer_email: string | null;
  created_at: string;
};

const initialState: RolePermissionActionState = {};

const permissionLabels: Record<string, string> = {
  manage_inventory_variant_policies: "Manage inventory variant policies",
  approve_customer_returns: "Approve/reject customer returns",
  approve_warranty_claims: "Approve warranty claims",
  approve_exchanges: "Approve exchanges/replacements",
  approve_supplier_returns: "Approve supplier returns",
  manage_stock_corrections: "Manage stock corrections",
  cancel_sales: "Cancel sales",
  cancel_purchases: "Cancel purchases",
};

export function RolePermissionManager({
  users,
  managers,
  audit,
}: {
  users: RoleOverviewItem[];
  managers: ManagerOverviewItem[];
  audit: PermissionAuditItem[];
}) {
  const [roleState, roleAction, rolePending] = useActionState(
    setAppProfileRole,
    initialState,
  );

  return (
    <div className="permission-management">
      <section className="stock-card" aria-labelledby="assign-role-title">
        <h2 id="assign-role-title">Assign application role</h2>
        <form className="stock-form" action={roleAction}>
          {roleState.error && (
            <p className="form-message form-message-error" role="alert">
              {roleState.error}
            </p>
          )}
          {roleState.message && (
            <p className="form-message form-message-success" role="status">
              {roleState.message}
            </p>
          )}
          <label className="stock-field" htmlFor="role-user">
            Authenticated user
            <select id="role-user" name="userId" required>
              <option value="">Select user</option>
              {users.map((item) => (
                <option value={item.user_id} key={item.user_id}>
                  {item.email ?? item.user_id}
                  {item.role ? ` — ${formatRole(item.role)}` : " — No role"}
                </option>
              ))}
            </select>
          </label>
          <label className="stock-field" htmlFor="role-value">
            Role
            <select id="role-value" name="role" required>
              <option value="">Select role</option>
              <option value="manager">Manager</option>
              <option value="counter_staff">Counter Staff</option>
              <option value="warehouse_godown_staff">
                Warehouse/Godown Staff
              </option>
            </select>
          </label>
          <label className="stock-field" htmlFor="role-reason">
            Reason
            <textarea
              id="role-reason"
              name="reason"
              maxLength={500}
              rows={3}
            />
          </label>
          <button className="button" disabled={rolePending} type="submit">
            {rolePending ? "Saving role…" : "Assign role"}
          </button>
        </form>
      </section>

      <section className="stock-card" aria-labelledby="manager-permissions-title">
        <h2 id="manager-permissions-title">Manager permissions</h2>
        {managers.length === 0 ? (
          <p>No Manager accounts have been assigned.</p>
        ) : (
          managers.map((manager) => (
            <ManagerPermissionGroup
              key={manager.user_id}
              manager={manager}
            />
          ))
        )}
      </section>

      <section className="stock-card" aria-labelledby="permission-audit-title">
        <h2 id="permission-audit-title">Permission audit history</h2>
        {audit.length === 0 ? (
          <p>No permission changes have been recorded.</p>
        ) : (
          <ol className="permission-audit-list">
            {audit.map((item) => (
              <li key={item.id}>
                <div className="permission-audit-action">
                  <strong>
                    {item.action === "granted" ? "Granted" : "Revoked"}
                  </strong>
                  <span>
                    {permissionLabels[item.permission] ?? item.permission}
                  </span>
                </div>
                <div className="permission-audit-manager">
                  <span>
                    Manager: {item.manager_email ?? item.manager_user_id}
                  </span>
                  {item.reason && (
                    <span className="permission-audit-reason">
                      Reason: {item.reason}
                    </span>
                  )}
                </div>
                <time className="permission-audit-time" dateTime={item.created_at}>
                  {new Intl.DateTimeFormat("en-PK", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Asia/Karachi",
                  }).format(new Date(item.created_at))}
                </time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function ManagerPermissionGroup({
  manager,
}: {
  manager: ManagerOverviewItem;
}) {
  const [grantState, grantAction, grantPending] = useActionState(
    grantManagerPermission,
    initialState,
  );
  const [revokeState, revokeAction, revokePending] = useActionState(
    revokeManagerPermission,
    initialState,
  );

  return (
    <article className="manager-permission-group">
      <h3>{manager.email ?? manager.user_id}</h3>
      <ul>
        {Object.keys(permissionLabels).map((permission) => (
          <li key={permission}>
            {permissionLabels[permission]}:{" "}
            <strong>
              {manager.permissions.includes(permission)
                ? "Granted"
                : "Not granted"}
            </strong>
          </li>
        ))}
      </ul>

      <form className="stock-form" action={grantAction}>
        {grantState.error && (
          <p className="form-message form-message-error" role="alert">
            {grantState.error}
          </p>
        )}
        {grantState.message && (
          <p className="form-message form-message-success" role="status">
            {grantState.message}
          </p>
        )}
        <input name="managerUserId" type="hidden" value={manager.user_id} />
        <label className="stock-field" htmlFor={`permission-${manager.user_id}`}>
          Permission
          <select id={`permission-${manager.user_id}`} name="permission" required>
            <option value="">Select permission</option>
            {Object.entries(permissionLabels).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label
          className="stock-field"
          htmlFor={`permission-reason-${manager.user_id}`}
        >
          Reason
          <textarea
            id={`permission-reason-${manager.user_id}`}
            name="reason"
            maxLength={500}
            rows={2}
          />
        </label>
        <button
          className="button"
          disabled={grantPending}
          type="submit"
        >
          Grant permission
        </button>
      </form>
      <form className="stock-form" action={revokeAction}>
        {revokeState.error && (
          <p className="form-message form-message-error" role="alert">
            {revokeState.error}
          </p>
        )}
        {revokeState.message && (
          <p className="form-message form-message-success" role="status">
            {revokeState.message}
          </p>
        )}
        <input name="managerUserId" type="hidden" value={manager.user_id} />
        <label className="stock-field" htmlFor={`revoke-permission-${manager.user_id}`}>
          Permission to revoke
          <select
            id={`revoke-permission-${manager.user_id}`}
            name="permission"
            required
          >
            <option value="">Select permission</option>
            {Object.entries(permissionLabels).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label
          className="stock-field"
          htmlFor={`revoke-reason-${manager.user_id}`}
        >
          Reason
          <textarea
            id={`revoke-reason-${manager.user_id}`}
            name="reason"
            maxLength={500}
            rows={2}
          />
        </label>
        <button
          className="button button-secondary"
          disabled={revokePending}
          type="submit"
        >
          Revoke permission
        </button>
      </form>
    </article>
  );
}

function formatRole(role: string) {
  if (role === "owner") return "Owner";
  if (role === "manager") return "Manager";
  if (role === "counter_staff") return "Counter Staff";
  if (role === "warehouse_godown_staff") return "Warehouse/Godown Staff";
  return "No role";
}
