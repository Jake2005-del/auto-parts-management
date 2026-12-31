# Auto Parts Management

A fictional portfolio project demonstrating a small, authenticated stock and part-identification workflow for an auto spare-parts shop. It includes stock records, stock movements, and godown locations using Next.js and Supabase.

> **Demo only:** This project uses fictional sample data. It is not a production-ready commercial system and has not been validated as a solution for real businesses.

## Features

- Email/password sign-up and login with email confirmation.
- Role-aware application actions for four demo roles.
- Stock management:
  - View stock items and recent stock movements.
  - Record stock-in, stock-out, and adjustment movements.
  - Prevent stock changes that would result in a negative quantity.
- Part identification:
  - Create, edit, and search parts by name or optional primary identifier.
  - Duplicate primary identifiers are allowed and reported with an informational warning.
  - Store one optional default selling price in PKR per part; Owner and Counter Staff can set it, and all roles can view it.
- Godown locations:
  - Create, edit, search, and view locations.
  - Assign one primary location to a stock item through the stock workflow.
  - View assigned stock items on a location detail page.
- Dashboard with fictional-data counts, recent movements, search, and role-aware shortcuts.
- Customer management:
  - Create, edit, search, view, activate, and deactivate fictional customers.
  - Owner and Counter Staff can manage customers; Warehouse/Godown Staff has view-only access.
- Supplier management:
  - Create, edit, search, view, activate, and deactivate fictional suppliers.
  - Owner and Warehouse/Godown Staff can manage suppliers; Counter Staff has view-only access.
- Sales:
  - Create and edit sale drafts, review current stock and prices, issue cash-paid invoices, and view sale history.
  - Owner and Counter Staff can create and issue sales; Owners and Managers with the cancel-sale permission can cancel issued sales.
  - Cancellation preserves invoice history and restores stock through reversal movements.
- Business settings:
  - Owner can edit shop details, invoice prefix/footer, and the active logo.
  - New invoices snapshot business details and an immutable private logo path at issue time; A4 and 80mm printing use those saved values.

## Technology

- Next.js App Router
- TypeScript
- Supabase Auth and Supabase client libraries
- Supabase PostgreSQL

## Demo roles and permissions

All roles can view and search parts, stock quantities, movements, and locations.

| Capability | Owner | Manager | Counter Staff | Warehouse/Godown Staff |
|---|---:|---:|---:|---:|
| Create or edit part details | Yes | No | No | No |
| Record stock-in, stock-out, or adjustment | Yes | Permission only | No | No |
| View locations | Yes | Yes | Yes | Yes |
| Create or edit locations | Yes | No | No | Yes |
| Assign or change a part's primary location | Yes | No | No | Yes |
| Create, edit, activate, or deactivate customers | Yes | No | Yes | No |
| View and search customers | Yes | Yes | Yes | Yes |
| Create, edit, activate, or deactivate suppliers | Yes | No | No | Yes |
| View and search suppliers | Yes | Yes | Yes | Yes |
| Create, edit, and issue sale drafts | Yes | No | Yes | No |
| View sales and invoices | Yes | Yes | Yes | Yes |
| Cancel an issued sale | Yes | Permission only | No | No |
| View invoice business settings | Yes | Yes | Yes | Yes |
| Manage business settings and active logo | Yes | No | No | No |

These are application roles stored in `app_profiles`; they are distinct from Supabase Auth accounts.

## Local setup

### Prerequisites

- Node.js and npm
- A Supabase project

### Install and configure

1. Get a local copy of this repository and open a terminal in its root directory.
2. Install the locked dependencies:

   ```sh
   npm ci
   ```

3. Copy `.env.example` to `.env.local`.

   PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   macOS/Linux:

   ```sh
   cp .env.example .env.local
   ```

4. In your local `.env.local`, configure these variable names with values from your own Supabase project:

   ```text
   NEXT_PUBLIC_SUPABASE_URL
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
   ```

   Do not commit `.env.local` or share its values.

5. Apply the database migrations and seed data as described below.
6. Start the development server:

   ```sh
   npm run dev
   ```

7. Open `http://localhost:3000`.

## Supabase database setup

Use a Supabase project where Supabase Auth is available. The migrations rely on Supabase-managed Auth objects, including `auth.users` and `auth.uid()`; they do not install or configure Supabase Auth.

Using your Supabase project's SQL Editor, run the migration files in chronological order, one at a time:

1. `supabase/migrations/20261220123500_increment4_stock_management.sql`
2. `supabase/migrations/20261220140000_increment5_stock_item_creation.sql`
3. `supabase/migrations/20261220183100_increment6_godown_location.sql`
4. `supabase/migrations/20261221190800_increment7_part_edit.sql`
5. `supabase/migrations/20261226120000_increment8_customer_supplier.sql`
6. `supabase/migrations/20261226133000_increment9_purchase_procurement.sql`
7. `supabase/migrations/20261226140000_increment10_purchase_workflow_fixes.sql`
8. `supabase/migrations/20261226151000_increment11_purchase_cancellation_status.sql`
9. `supabase/migrations/20261226170000_increment12_selling_price_foundation.sql`
10. `supabase/migrations/20261226180000_increment13_sales_database_foundation.sql`
11. `supabase/migrations/20261227081700_increment14_business_settings.sql`
12. `supabase/migrations/20261227095000_increment15_owner_manager_foundation.sql`

Then run `supabase/seed.sql` to insert the fictional demo stock, customer, and supplier records. The stock seed uses `ON CONFLICT (id) DO NOTHING`, so rerunning it does not overwrite existing stock records. Customer and supplier seed reruns add only missing fictional name matches and preserve existing records.

The increment 14 migration creates the private `business-logos` Storage bucket and its role policies. Increment 15 converts existing `owner_manager` profiles to `owner`, adds separate Manager permissions and role-management RPCs. Existing invoices keep their original numbers and legacy appearance; branding snapshots are recorded only when new sales are issued.

Signing up creates an authentication account; it does not automatically create an `app_profiles` row or assign an application role. No automatic role-provisioning trigger is included. Before role-protected features are available, a trusted project maintainer must manually provision the user's role in `app_profiles` through a secure administrative process. Do not expose administrative credentials to the browser.

## Security notes

- The application uses the Supabase publishable key and project URL through the two `NEXT_PUBLIC_` variables above. A publishable key is browser-visible; it is not a substitute for database authorization.
- Database access is governed by Row Level Security policies and role-checking database functions in the migrations. Keep those policies enabled.
- Business logos are stored in a private bucket. Signed URLs are generated for authenticated invoice views; normal replacement/removal never overwrites or deletes prior logo objects because issued invoices retain their object paths.
- Never put a Supabase service-role key, password, or other private credential in a `NEXT_PUBLIC_` variable, source file, or public repository.
- Keep `.env.local` private. The root `.gitignore` excludes environment files other than `.env.example`.
- Use only fictional data in this demo. Review and test security controls independently before any real-data or production use.

## Current limitations

- The stock records and seed data are fictional; no live shop data or customer records should be used.
- Selling price is a nullable default per part. Customer-specific price levels and sale-time overrides are out of scope; invoice lines snapshot the selected price at issuance.
- Customer and supplier records are fictional masters; balances, khata, supplier payments, returns, and financial links are not implemented.
- Sales supports draft, cash-paid issuance, owner-only cancellation, immutable business branding snapshots, and A4/80mm invoice printing. Credit, partial payments, returns/refunds, and expenses are not implemented.
- This is a single demo workspace, not a multi-tenant SaaS product.
- It does not provide customer credit or partial payments, returns/refunds, expenses, profit reporting, or accounting.
- It does not verify vehicle fitment, compatibility, or alternate-part references.
- Each stock item has one primary location. Duplicate location labels and duplicate part identifiers are not blocked; the interface can show informational warnings.
- Application roles require maintainer provisioning; there is no self-service role assignment.
- No automated project test suite is configured.
- The project has not been established as production-ready for real inventory, financial data, or commercial operations.

## Project status

This repository is a learning and portfolio demo of selected auto-parts workflows. Features and role behavior reflect the included application and database migrations; they should not be interpreted as a complete shop-management system or evidence of market validation.
