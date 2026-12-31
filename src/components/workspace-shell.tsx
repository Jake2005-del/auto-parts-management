"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { logOut } from "@/app/actions/auth";
import { Badge } from "@/components/ui";

export type WorkspaceRole =
  | "owner"
  | "manager"
  | "counter_staff"
  | "warehouse_godown_staff";

type IconName =
  | "dashboard"
  | "inventory"
  | "warehouse"
  | "sales"
  | "purchases"
  | "customers"
  | "suppliers"
  | "returns"
  | "delivery"
  | "accounting"
  | "reports"
  | "settings"
  | "profile"
  | "logout";

type NavItem = {
  label: string;
  mobileLabel?: string;
  icon: IconName;
  href?: string;
  roles?: WorkspaceRole[];
  action?: "logout";
};

const roles: WorkspaceRole[] = [
  "owner",
  "manager",
  "counter_staff",
  "warehouse_godown_staff",
];

const navigationGroups: {
  id: string;
  label: string;
  mobileLabel?: string;
  items: NavItem[];
}[] = [
  {
    id: "overview",
    label: "Overview",
    items: [{ label: "Dashboard", icon: "dashboard", href: "/dashboard" }],
  },
  {
    id: "operations",
    label: "Business Operations",
    mobileLabel: "Operations",
    items: [
      { label: "Inventory", icon: "inventory", href: "/stock", roles },
      { label: "Warehouse", icon: "warehouse", href: "/locations", roles },
      { label: "Sales", icon: "sales", href: "/sales", roles },
      { label: "Purchases", icon: "purchases", href: "/purchases", roles },
      { label: "Customers", icon: "customers", href: "/customers", roles },
      { label: "Suppliers", icon: "suppliers", href: "/suppliers", roles },
      {
        label: "Returns & Warranty",
        mobileLabel: "Returns",
        icon: "returns",
      },
      {
        label: "Delivery & Cargo",
        mobileLabel: "Delivery",
        icon: "delivery",
      },
    ],
  },
  {
    id: "insights",
    label: "Finance & Insights",
    mobileLabel: "Finance",
    items: [
      { label: "Accounting", icon: "accounting" },
      {
        label: "Reports & Analytics",
        mobileLabel: "Reports",
        icon: "reports",
      },
    ],
  },
  {
    id: "preferences",
    label: "Preferences",
    items: [
      {
        label: "Settings",
        icon: "settings",
        href: "/settings",
        roles: ["owner"],
      },
    ],
  },
  {
    id: "account",
    label: "Account",
    items: [
      { label: "My Profile", icon: "profile" },
      { label: "Log out", icon: "logout", action: "logout" },
    ],
  },
];

export function WorkspaceShell({
  children,
  role,
}: {
  children: ReactNode;
  role: WorkspaceRole | null;
}) {
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const [expandedGroups, setExpandedGroups] = useState<
    Record<string, boolean>
  >(
    Object.fromEntries(navigationGroups.map((group) => [group.id, true])),
  );

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("auto-parts-theme");
    if (savedTheme !== "light" && savedTheme !== "dark") return;

    document.documentElement.dataset.theme = savedTheme;
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    window.localStorage.setItem("auto-parts-theme", nextTheme);
  }

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function closeMobileMenu() {
    if (mobileOpen) mobileMenuButtonRef.current?.focus();
    setMobileOpen(false);
  }

  useEffect(() => {
    if (!mobileOpen) return;

    const navigation = document.getElementById("workspace-main-navigation");
    const focusableElements = () =>
      Array.from(
        navigation?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);

    navigation?.querySelector<HTMLButtonElement>(
      ".workspace-mobile-close",
    )?.focus();

    function handleNavigationKeys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        mobileMenuButtonRef.current?.focus();
        setMobileOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = focusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    window.addEventListener("keydown", handleNavigationKeys);
    return () => window.removeEventListener("keydown", handleNavigationKeys);
  }, [mobileOpen]);

  return (
    <div className="workspace-shell" data-compact={compact}>
      {mobileOpen && (
        <button
          aria-label="Close navigation menu"
          className="workspace-backdrop"
          onClick={closeMobileMenu}
          type="button"
        />
      )}
      <aside
        aria-label="Main navigation"
        aria-modal={mobileOpen ? true : undefined}
        className={`workspace-sidebar${mobileOpen ? " is-mobile-open" : ""}`}
        id="workspace-main-navigation"
        role={mobileOpen ? "dialog" : undefined}
      >
        <div className="workspace-mobile-drawer-top">
          <button
            aria-label="Close navigation menu"
            className="workspace-mobile-close"
            onClick={closeMobileMenu}
            type="button"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="workspace-brand">
          <span aria-hidden="true" className="workspace-brand-mark">
            AP
          </span>
          <span className="workspace-brand-name">
            <strong>Auto Parts</strong>
            <small>Management</small>
          </span>
        </div>

        <nav className="workspace-navigation">
          {navigationGroups.map((group) => {
            const expanded = expandedGroups[group.id];
            const visibleItems = group.items.filter(
              (item) => !item.roles || (role !== null && item.roles.includes(role)),
            );

            return (
              <section className="workspace-nav-group" key={group.id}>
                <button
                  aria-expanded={expanded}
                  aria-label={group.label}
                  className={`workspace-nav-heading${group.mobileLabel ? " has-mobile-label" : ""}`}
                  onClick={() =>
                    setExpandedGroups((current) => ({
                      ...current,
                      [group.id]: !current[group.id],
                    }))
                  }
                  title={compact ? group.label : undefined}
                  type="button"
                >
                  <span className="workspace-nav-heading-desktop">
                    {group.label}
                  </span>
                  {group.mobileLabel && (
                    <span
                      aria-hidden="true"
                      className="workspace-nav-heading-mobile"
                    >
                      {group.mobileLabel}
                    </span>
                  )}
                  <span aria-hidden="true" className="workspace-nav-chevron">
                    {expanded ? "−" : "+"}
                  </span>
                </button>
                {expanded && (
                  <ul className="workspace-nav-list">
                    {visibleItems.map((item) => {
                      const active = item.href ? isActive(item.href) : false;
                      const accessibleLabel = item.href
                        ? item.label
                        : `${item.label} — coming soon`;
                      const itemLabel = (
                        <span
                          className={`workspace-nav-label${item.mobileLabel ? " has-mobile-label" : ""}`}
                        >
                          <span className="workspace-nav-desktop-label">
                            {item.label}
                          </span>
                          {item.mobileLabel && (
                            <span
                              aria-hidden="true"
                              className="workspace-nav-mobile-label"
                            >
                              {item.mobileLabel}
                            </span>
                          )}
                        </span>
                      );

                      return (
                        <li key={item.label}>
                          {item.action === "logout" ? (
                            <form action={logOut}>
                              <button
                                aria-label="Log out"
                                className="workspace-nav-link workspace-logout"
                                onClick={closeMobileMenu}
                                title={compact ? "Log out" : undefined}
                                type="submit"
                              >
                                <Icon name={item.icon} />
                                {itemLabel}
                              </button>
                            </form>
                          ) : item.href ? (
                            <Link
                              aria-label={
                                compact || item.mobileLabel
                                  ? item.label
                                  : undefined
                              }
                              aria-current={active ? "page" : undefined}
                              className={`workspace-nav-link${active ? " is-active" : ""}`}
                              href={item.href}
                              onClick={closeMobileMenu}
                              title={compact ? item.label : undefined}
                            >
                              <Icon name={item.icon} />
                              {itemLabel}
                            </Link>
                          ) : (
                            <span
                              aria-label={accessibleLabel}
                              aria-disabled="true"
                              className="workspace-nav-link is-disabled"
                              title={compact ? accessibleLabel : undefined}
                            >
                              <Icon name={item.icon} />
                              {itemLabel}
                              <span className="workspace-coming-soon">
                                Soon
                              </span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </nav>

        <div className="workspace-sidebar-footer">
          <button
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            aria-pressed={compact}
            className="workspace-compact-toggle"
            onClick={() => setCompact((current) => !current)}
            title={compact ? "Expand sidebar" : "Collapse sidebar"}
            type="button"
          >
            <Icon name="collapse" />
            <span className="workspace-nav-label">
              {compact ? "Expand sidebar" : "Collapse sidebar"}
            </span>
          </button>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="workspace-topbar-start">
            <button
              aria-controls="workspace-main-navigation"
              aria-expanded={mobileOpen}
              aria-label="Open navigation menu"
              className="workspace-mobile-menu"
              onClick={() => setMobileOpen(true)}
              ref={mobileMenuButtonRef}
              type="button"
            >
              <Icon name="menu" />
            </button>
            <span className="workspace-topbar-title">
              <span className="workspace-topbar-title-full">
                Business workspace
              </span>
              <span
                aria-hidden="true"
                className="workspace-topbar-title-compact"
              >
                Workspace
              </span>
            </span>
          </div>
          <div className="workspace-topbar-end">
            <Badge className="workspace-demo-badge" tone="warning">
              <span className="workspace-demo-badge-full">
                Fictional sample data
              </span>
              <span
                aria-hidden="true"
                className="workspace-demo-badge-compact"
              >
                Fictional data
              </span>
            </Badge>
            <Badge className="workspace-role">
              {role ? formatRole(role) : "Role not assigned"}
            </Badge>
            <button
              aria-label="Toggle light and dark theme"
              className="workspace-theme-toggle"
              onClick={toggleTheme}
              title="Toggle light and dark theme"
              type="button"
            >
              <Icon name="theme" />
              <span>Theme</span>
            </button>
            <span
              aria-label={
                role ? `${formatRole(role)} account` : "Account role not assigned"
              }
              className="workspace-user-avatar"
              role="img"
              title={role ? `${formatRole(role)} account` : "Account"}
            >
              <Icon name="profile" />
            </span>
          </div>
        </header>
        <div className="workspace-content">{children}</div>
      </div>
    </div>
  );
}

function formatRole(role: WorkspaceRole) {
  if (role === "owner") return "Owner";
  if (role === "manager") return "Manager";
  if (role === "counter_staff") return "Counter Staff";
  return "Warehouse Staff";
}

function Icon({
  name,
}: {
  name: IconName | "close" | "collapse" | "menu" | "theme";
}) {
  const paths: Record<string, ReactNode> = {
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
    inventory: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
    warehouse: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z" /><path d="M9 21v-7h6v7M3 10h18" /></>,
    sales: <><path d="M4 4h16v16H4z" /><path d="M8 9h8M8 13h5M8 17h8" /></>,
    purchases: <><path d="M4 4h16v16H4z" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
    customers: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1H3ZM16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.6V20" /></>,
    suppliers: <><path d="M3 7h18v13H3zM7 7V4h10v3M8 12h8M8 16h5" /></>,
    returns: <><path d="M9 14 4 9l5-5" /><path d="M4 9h9a7 7 0 0 1 0 14h-2" /></>,
    delivery: <><path d="M3 6h11v12H3zM14 10h4l3 3v5h-7z" /><circle cx="7.5" cy="19" r="1.5" /><circle cx="17.5" cy="19" r="1.5" /></>,
    accounting: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h3" /></>,
    reports: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9L16 20h-3l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.5-.9L13 7h3l.3 1.8a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1-.1 2.4Z" /></>,
    profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    collapse: <><path d="M4 5h16M4 12h16M4 19h16" /><path d="m9 9 3 3-3 3" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    theme: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  };

  return (
    <svg
      aria-hidden="true"
      className={`workspace-icon icon-${name}`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}
