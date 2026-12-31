# Stage 6: Technical Architecture Proposal

**Status:** Prepared for Stage 6 approval; not implementation authorization.

**Scope:** Three-module internal portfolio/demo MVP:
1. Stock Management
2. Part Identification
3. Godown Location

This proposal follows the approved Stage 5 requirements and does not change their scope. It does not create a database schema, application code, credentials, or environment configuration.

## 1. Approved requirements versus recommendations

### Approved requirements

- The MVP remains an internal demo using clearly labeled fictional or sample data.
- The three approved modules are Stock Management, Part Identification, and Godown Location.
- One primary location per part.
- Proposed roles: Owner/Manager, Counter Staff, and Warehouse/Godown Staff.
- The Stage 5 permission matrix and required pages remain in effect.
- Stock quantity and movement-history updates must be committed atomically at the database level; quantity and movement history cannot be updated independently.
- Stock movements are preserved and negative quantities are prohibited.
- Sales, purchasing, credit, payments, accounting, fitment, compatibility, branches, and multiple warehouses remain excluded.
- Duplicate location-label handling remains open.

### Technical recommendations

- Use Next.js App Router with TypeScript for a single, understandable web application. This stack is a Stage 6 recommendation awaiting approval, not an approved Stage 5 requirement.
- Use Supabase PostgreSQL as the application database. This is a Stage 6 recommendation awaiting approval, not an approved Stage 5 requirement.
- Use Supabase Auth for login and Supabase Row Level Security (RLS) for database-level authorization. These are Stage 6 recommendations awaiting approval, not approved Stage 5 requirements.
- Use server-side Next.js operations for sensitive stock writes and authorization checks.
- Keep the MVP as a single authenticated demo workspace rather than implementing organization-management or multi-tenancy.
- Do not use Supabase Storage unless a later approved requirement needs file uploads.
- Store timestamps in UTC and display business-facing times in Pakistan Standard Time (Asia/Karachi).

### Assumptions

- The demo may use a small Supabase dataset and one hosted project.
- Three user accounts or demo personas are sufficient for an MVP.
- The laptop will be used for development and testing, while Supabase may run in a hosted project.
- No local database server, Redis cache, separate backend framework, message queue, or separate file server is required for this MVP.
- External hosting provider, Supabase plan, and account ownership are deferred to deployment planning after implementation and testing. Exact package versions are implementation decisions to be made with compatibility in mind.

## 2. Recommended simple architecture

```mermaid
flowchart LR
    U[Browser on laptop or mobile] -->|HTTPS| N[Next.js App Router application]
    N -->|Authenticated requests| SA[Server-side validation and authorization]
    SA -->|SQL through Supabase client| DB[(Supabase PostgreSQL)]
    A[Supabase Auth] -->|User session| N
    DB -->|RLS enforcement| DB
    DB --> P[Part Identification]
    DB --> S[Stock Management]
    DB --> L[Godown Location]
    P --- S
    P --- L
```

The browser is responsible for forms, navigation, search, loading states, and clear confirmation prompts. It should not be trusted to enforce permissions or stock rules.

Next.js server components and server-side form operations should read and change approved data. Supabase remains the common database and authentication service.

## 3. Frontend, backend, and database

### Frontend

Next.js App Router provides the screens and routing required by Stage 5:

- `/`
- `/stock`
- `/locations`
- `/locations/[id]`

**Consolidated routing clarification:** `/stock` is the approved part-management route for the MVP. It provides part search, creation, editing, quantity and movement-history views, and stock-movement operations. Dedicated `/parts`, `/parts/new`, and `/parts/[id]` routes are not required.

Reusable UI components should cover search, tables or cards, forms, buttons, status messages, confirmations, and demo-data notices. This keeps the interface consistent without introducing a separate design system package.

### Backend

For this MVP, Next.js server-side operations are the backend. They should:

- Verify authentication.
- Verify the user's role.
- Validate required fields and quantities.
- Confirm that parts and locations exist.
- Prevent negative stock results.
- Preserve a movement record for every stock change.
- Return clear, non-sensitive errors.

Stock writes must be checked and committed atomically at the database level. The resulting quantity and movement history must be committed together by a database operation such as a transaction or database function, so one cannot change independently of the other.

### Database

The database will conceptually contain:

- **Part:** descriptive name, optional primary identifier, optional notes, and current demo quantity.
- **Location:** required location label and optional generic rack, bin, or area fields if approved terminology is confirmed.
- **Part-to-location assignment:** at most one primary location per part.
- **Stock movement:** part, movement type, quantity, reason, timestamp, and responsible user.
- **User role/profile:** the application role assigned to an authenticated demo user.

These are logical entities for architecture planning, not a requested SQL schema.

One primary location should be the only location relationship in the approved demo. Duplicate location-label behavior will remain unresolved until it is approved.

## 4. Module connections

### Part Identification

Part Identification creates and maintains the central part record. It also connects a part to a quantity and, where one is assigned, a primary location.

### Stock Management

Stock Management reads the selected part and writes an immutable movement history plus the resulting quantity. It does not implement sales, purchases, profit, accounting, or invoice logic.

### Godown Location

Godown Location creates and lists controlled demo locations. A location detail page shows the parts currently assigned to it. Location assignment changes only the part-location relationship and should not silently modify quantity or movement history.

All three modules share the same part record, but each module presents only the operations allowed by the user's role.

## 5. Authentication and role-based access

Supabase Auth should issue the user's authenticated session. The application should map a user to one of these demo roles:

| Capability | Owner/Manager | Counter Staff | Warehouse/Godown Staff |
|---|---:|---:|---:|
| View parts, quantities, movements, and locations | Yes | Yes | Yes |
| Search and identify a part | Yes | Yes | Yes |
| Create or edit basic part details | Yes | Yes | No |
| Record stock in, stock out, or adjustment | Yes | Yes | No |
| Create or edit demo location records | Yes | No | Yes |
| Assign or change a primary location | Yes | No | Yes |
| View demo-data status | Yes | Yes | Yes |

The role matrix is the Stage 5 approved proposed model. Before development, it should be implemented consistently in application checks and Supabase RLS policies.

Dashboard quick-action visibility follows the same boundary:

| Dashboard action | Owner/Manager | Counter Staff | Warehouse/Godown Staff |
|---|---:|---:|---:|
| Add Part | Yes | Yes | No |
| Find Location | Yes | Yes | Yes |
| Record Stock Change | Yes | Yes | No |

Users must not be able to modify their own roles. Role assignment must be protected by server-side authorization and enforced by Supabase RLS; UI hiding alone is not sufficient.

## 6. Supabase RLS and data isolation

RLS should be the final enforcement layer for every business table. UI hiding is not authorization.

Recommended policy behavior:

- No unauthenticated access to demo business data.
- An authenticated user may read the approved demo data.
- Write permissions are allowed only for roles specified in the matrix.
- Users cannot assign or change their own role. Role assignment operations must be protected server-side and by RLS.
- Movement-history inserts are restricted to authorized stock-change operations.
- Direct or bulk database operations are not permitted to bypass role checks or negative-quantity rules.
- Stock quantity and movement-history updates must use one atomic database operation.

The MVP has no organization or branch management requirement. Therefore, multi-tenancy is excluded, and no organization/tenant boundary will be implemented.

If the product later becomes a real shared SaaS product, the architecture should add an explicit organization/workspace identifier and organization-scoped RLS policies. That is a future decision, not a requirement of this demo.

## 7. Server and client responsibilities

| Responsibility | Browser/client | Next.js server | Supabase/PostgreSQL |
|---|---|---|---|
| Navigation and UI state | Yes | Shared rendering | No |
| Form usability and basic validation | Yes | Yes | Backstop constraints |
| Authentication session | Session used | Verify session | Issue session |
| Role checks | Hide unauthorized actions | Verify | RLS enforcement |
| Stock movement and quantity updates | No | Coordinate and confirm | Mandatory atomic database commit |
| Movement history preservation | No | Request create | Store and protect |
| Final authorization | No | Yes | RLS |

Client validation improves usability but is not security. The server and database remain authoritative.

## 8. Validation, errors, and logging

- Use a TypeScript-compatible schema-validation library for server-side and form validation only if it remains light for the MVP.
- Required fields should trim whitespace and reject blank values.
- Quantity values must be whole numbers; stock-out and resulting adjustments must not produce negative quantities.
- Stock adjustment and consequential removal actions require confirmation.
- Search should produce clear no-result states and Add Part actions.
- Loading, empty, success, validation, and not-found states should remain visible.
- Error messages should be understandable and should not expose database details or secrets.
- Logging should avoid passwords, tokens, personal records, and unnecessary customer information.
- For the demo, prioritize server errors and failed authorization events over an expensive monitoring setup.

## 9. Storage and attachments

Supabase Storage is not required by the approved MVP. The proposed part records use text fields only. No image, document, or receipt upload is approved.

If storage is approved later, each file should be associated with one approved record, and access should use least-privilege storage policies. It should not expose public URLs for private demo data.

## 10. Laptop and resource constraints

The MVP should use one Next.js application and one Supabase project. This reduces setup and maintenance compared with a separate frontend, API server, queue, cache, and custom database host.

Practical choices:

- Develop on the existing laptop using a normal local Next.js environment.
- Use one hosted Supabase project for the demo database and authentication.
- Keep a small fictional sample dataset rather than large imports.
- Prefer server-rendered pages and straightforward queries.
- Avoid unnecessary packages, background workers, microservices, and separate analytics products.
- Run targeted tests for three core journeys, permissions, quantity rules, and location assignment rather than building a large infrastructure suite.

This is sufficient for a portfolio demo but should not be represented as a tested production system for real inventory.

## 11. Backup and recovery

For this demo, recovery should remain simple:

- Keep a small fictional seed dataset that can recreate the demo quickly.
- Never place live customer or inventory data in the demo project.
- Provide a manual export of important demonstration data.
- Restore only from the fictional seed dataset or a manual export; production-grade backup and recovery objectives are outside this portfolio/demo scope.

## 12. Deployment and environment configuration

Recommended deployment shape:

- Deploy the Next.js application to one compatible web-hosting service.
- Host the database and authentication in one Supabase project.
- Use separate environment variables for local development and deployed demo use.
- Store only public browser-safe Supabase values in the Next.js browser bundle.
- Keep service-role credentials and private keys exclusively on server-side infrastructure.

Environment variables should be documented by name but never commit or record their actual values in source documents.

The final hosting provider, Supabase plan, and account ownership are not Stage 6 architecture decisions. They are deferred to deployment planning.

## 13. Implementation sequence

Recommended architecture work should be accepted before coding. After approval:

1. Establish Next.js App Router structure and Supabase environment.
2. Implement authentication and demo-role mapping.
3. Implement the part master and search.
4. Implement one-primary-location assignment.
5. Implement stock movements and quantity updates.
6. Apply RLS and test role boundaries.
7. Review responsive pages, loading states, and acceptance criteria.

Database schema and migrations must remain separate future implementation artifacts. They are not part of this Stage 6 proposal or approval.

## 14. Technical decisions requiring approval

Before Stage 6 may be closed and Stage 7 considered, approve or change these items:

1. **Duplicate location labels:** Allow duplicates or require unique labels.
2. **Stack:** Confirm Next.js App Router, TypeScript, Supabase PostgreSQL/Auth, and no Storage usage for the MVP.
3. **Backend boundary:** Confirm Next.js server operations plus Supabase RLS.
4. **Data isolation:** Confirm a single demo workspace with no organization or tenant management.
5. **Role enforcement:** Confirm the proposed Stage 5 role matrix.
6. **Deployment:** Hosting provider, Supabase plan, and account ownership remain deferred to deployment planning.
7. **Timezone display:** Confirm UTC storage and Asia/Karachi display.
8. **Backup expectation:** Confirm simple fictional seed data plus manual export for demo recovery.

No application code or database setup should begin until these architecture decisions receive Stage 6 approval.
