# Auto Parts Management

A fictional portfolio project demonstrating a small, authenticated stock and part-identification workflow for an auto spare-parts shop. It includes stock records, stock movements, and godown locations using Next.js and Supabase.

> **Demo only:** This project uses fictional sample data. It is not a production-ready commercial system and has not been validated as a solution for real businesses.

## Features

- Email/password sign-up and login with email confirmation.
- Role-aware application actions for three demo roles.
- Stock management:
  - View stock items and recent stock movements.
  - Record stock-in, stock-out, and adjustment movements.
  - Prevent stock changes that would result in a negative quantity.
- Part identification:
  - Create, edit, and search parts by name or optional primary identifier.
  - Duplicate primary identifiers are allowed and reported with an informational warning.
- Godown locations:
  - Create, edit, search, and view locations.
  - Assign one primary location to a stock item through the stock workflow.
  - View assigned stock items on a location detail page.
- Dashboard with fictional-data counts, recent movements, search, and role-aware shortcuts.

## Technology

- Next.js App Router
- TypeScript
- Supabase Auth and Supabase client libraries
- Supabase PostgreSQL

## Demo roles and permissions

All roles can view and search parts, stock quantities, movements, and locations.

| Capability | Owner/Manager | Counter Staff | Warehouse/Godown Staff |
|---|---:|---:|---:|
| Create or edit part details | Yes | Yes | No |
| Record stock-in, stock-out, or adjustment | Yes | Yes | No |
| View locations | Yes | Yes | Yes |
| Create or edit locations | Yes | No | Yes |
| Assign or change a part's primary location | Yes | No | Yes |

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

Then run `supabase/seed.sql` to insert the fictional demo stock records. It can be rerun: conflicts on the seeded item IDs update their names and `is_fictional` flags without changing their existing quantities.

Signing up creates an authentication account; it does not automatically create an `app_profiles` row or assign an application role. No automatic role-provisioning trigger is included. Before role-protected features are available, a trusted project maintainer must manually provision the user's role in `app_profiles` through a secure administrative process. Do not expose administrative credentials to the browser.

## Security notes

- The application uses the Supabase publishable key and project URL through the two `NEXT_PUBLIC_` variables above. A publishable key is browser-visible; it is not a substitute for database authorization.
- Database access is governed by Row Level Security policies and role-checking database functions in the migrations. Keep those policies enabled.
- Never put a Supabase service-role key, password, or other private credential in a `NEXT_PUBLIC_` variable, source file, or public repository.
- Keep `.env.local` private. The root `.gitignore` excludes environment files other than `.env.example`.
- Use only fictional data in this demo. Review and test security controls independently before any real-data or production use.

## Current limitations

- The stock records and seed data are fictional; no live shop data or customer records should be used.
- This is a single demo workspace, not a multi-tenant SaaS product.
- It does not provide sales invoicing, purchasing, supplier accounting, customer credit or payments, returns, expenses, profit reporting, or accounting.
- It does not verify vehicle fitment, compatibility, or alternate-part references.
- Each stock item has one primary location. Duplicate location labels and duplicate part identifiers are not blocked; the interface can show informational warnings.
- Application roles require maintainer provisioning; there is no self-service role assignment.
- No automated project test suite is configured.
- The project has not been established as production-ready for real inventory, financial data, or commercial operations.

## Project status

This repository is a learning and portfolio demo of selected auto-parts workflows. Features and role behavior reflect the included application and database migrations; they should not be interpreted as a complete shop-management system or evidence of market validation.
