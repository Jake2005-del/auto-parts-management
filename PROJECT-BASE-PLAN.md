# Pakistan Auto Spare Parts - 8 Stage Base Plan

## Confirmed direction

- **Initially selected segment:** Wholesale B2B Auto Spare-Parts Businesses
- **Initial Stage 2 discovery segment:** Wholesale B2B auto spare-parts businesses
- **Decision status:** Approved for initial customer discovery
- **Approval scope:** The initial approval permits Stage 2 customer interviews and real workflow discovery preparation
- **Validation boundary:** This approval is NOT proof of market validation, customer demand, willingness to pay, or final product-market fit
- **Stage 2 status:** Completed with limited shop-specific discovery for the portfolio/demo project
- **Stage 2 workflow scope:** Customer order and sales; product identification and godown retrieval; stock recording; purchasing and suppliers; payments and outstanding credit; returns and replacements
- **Prepared Stage 2 materials:** Interview guide and existing workflow maps prepared and reviewed
- **Field status:** Customer interviews and external field observations were not conducted; field evidence remains pending
- **Stage 2 market-validation boundary:** Market validation, customer demand and willingness to pay remain unverified
- **Next-stage approval:** This closes Stage 2 and permits progression to Stage 3: Problem Validation and Prioritization for the portfolio/demo project
- **Stage 4 status:** Approved for the portfolio/demo project
- **Stage 4 positioning:** Internal auto-parts shop management demo
- **Stage 4 MVP scope:** Stock Management, Part Identification and Godown Location
- **Stage 4 validation boundary:** Commercial opportunity and external market demand remain unvalidated
- **Stage 4 progression:** Approval permits progression to Stage 5: Product Requirements and UX Planning
- **Evidence basis:** Customers observed at the user's brother's shop
- **Observed location example:** Badami Bagh, Lahore, Pakistan
- **Scope of finding:** One shop and its observed customers only; not a claim about the entire Pakistani market
- **Next decision:** Progress to Stage 3: Problem Validation and Prioritization for the portfolio/demo project

## Stage 1 research status

- **Expanded draft deliverable:** [02-stage1-pakistan-market-research.md](./discovery/02-stage1-pakistan-market-research.md)
- **Current status:** Expanded draft for review; wholesale B2B is approved only as the initial Stage 2 discovery segment, not as market validation
- **Evidence record:** [01-confirmed-direction-and-evidence.md](./discovery/01-confirmed-direction-and-evidence.md)
- **Stage 1 approval gate:** Initial target-segment approval recorded for Stage 2 discovery
- **Next decision:** Stage 2 is closed; progression to Stage 3: Problem Validation and Prioritization is approved, but Stage 3 work has not started

## Currently approved scope

This Canvas and synchronized plan cover only:

- The 8-stage base plan
- Business and Software columns for every stage
- The complete deliverable checklist
- Stage and scope approval gates
- Stage 1 planning for sourced market research

No application, website, database schema, Supabase setup, application code, or market research documents are approved at this stage.

## 8 development stages

| Stage | Business column | Software column | Key deliverables | Approval gate |
|---|---|---|---|---|
| 1. Industry and market research | Validate the initial segment and identify market constraints. | Define evidence sources and planning data. | Market and segment overview; competitor/alternative comparison | Confirm wholesale B2B or reconsider it |
| 2. Customer and workflow discovery | Interview owners and staff; map the real wholesale workflow. | Translate observed behavior into candidate software needs. | Interview guide; workflow maps | Approve target users and workflow scope |
| 3. Problem validation and prioritization | Separate evidence from hypotheses and rank commercial pain. | Map only high-confidence problems to potential capabilities. | Problem register; prioritized opportunities | Approve validated priorities |
| 4. Product and commercial model | Define buyer, value, category, pricing, sales and support. | Define MVP boundaries and excluded capabilities. | Product brief; buyer profile; MVP scope; exclusions; commercial validation plan | Approve product and commercial model |
| 5. Product requirements and UX planning | Validate existing/proposed journeys and roles. | PRD, routes, permissions, wireframes and acceptance criteria. | PRD; roles; journeys; page list; roadmap | Approved 2026-12-19: requirements and UX |
| 6. Technical architecture | Confirm operational, privacy, support and reliability requirements. | Next.js, Supabase, PostgreSQL, Auth, RLS and storage design. | Architecture; schema/migrations; RLS; authorization | Approve architecture and security |
| 7. Development | Confirm business behavior and increment acceptance. | Build only the approved MVP incrementally. | Next.js application; reusable components; tests | Approve increments and final MVP |
| 8. Testing, deployment and handover | Accept operational and support readiness. | Run checks and provide setup, migrations and limitations. | Setup/deployment docs; completed and incomplete work; limitations | Approve release or explicit hold |

## Stage requirements

### Stage 1 - Industry and market research

- Deliver an evidence-based Pakistan auto-spare-parts market overview with a research date.
- Compare wholesale B2B with retail shops, distributors, importers, online sellers, multi-branch businesses and vehicle buyers where relevant.
- Identify and compare alternatives: paper registers, spreadsheets, generic POS/inventory tools, existing platforms, custom systems and WhatsApp/social commerce.
- Record market constraints, adoption considerations, common workflows, source URLs, dates, assumptions and unresolved questions.
- Use confidence labels: **Confirmed by user**, **Research-supported**, **Observed example**, **Hypothesis**, and **Recommendation**.
- Do not represent one brother's shop or one competitor as a market-wide fact.
- Stage 1 gate: confirm wholesale B2B or reconsider it.

### Stage 2 - Customer and workflow discovery

- Create open, non-leading interview questions for owners and staff.
- Map purchasing, supplier, product identification, fitment, stock, stock adjustments, sales, invoices, returns, credit, payments, expenses, profit, staff roles, branches, communication and fulfilment only where relevant.
- Produce customer interview guide and existing-workflow maps.
- Gate: approve target users and workflow scope.

### Stage 3 - Problem validation and prioritization

- Record every candidate problem with ID, problem, affected user, workflow stage, current method, frequency, impact, evidence, confidence, workaround, potential value and open questions.
- Prioritize by business impact, frequency, urgency, affected users, willingness to pay, solution cost and competitive differentiation.
- Produce problem register and prioritized opportunity list.
- **Approved initial Portfolio/Demo MVP scope:** The following three areas are approved only as demo features:
  - Stock Management
  - Part Identification
  - Godown Location
- These demo features are not validated market requirements.
- Credit/payment management and returns/replacements are excluded from the initial MVP.
- This approval does not authorize technical architecture or coding.
- Market validation remains pending; this scope approval does not complete market validation or change the Stage 3 validation gate.
- Gate: approve validated problem priorities.

### Stage 4 - Product and commercial model

- Define exact target customer, decision-maker, primary roles, validated problem, value proposition and product category.
- Define MVP features, exclusions, pricing hypotheses, sales channels, onboarding, support, maintenance and main business risks.
- **Approval status:** Approved for the portfolio/demo project.
- **Product positioning:** Internal auto-parts shop management demo.
- **Approved MVP scope:** Stock Management, Part Identification and Godown Location.
- **Commercial validation boundary:** Commercial opportunity and external market demand remain unvalidated.
- **Progression approval:** Stage 4 approval permits progression to Stage 5: Product Requirements and UX Planning. This approval does not authorize Stage 5 work or technical implementation.
- Gate: Approved product and commercial model.

### Stage 5 - Product requirements and UX planning

- Produce personas, existing and proposed journeys, PRD, functional/non-functional requirements, roles and permission matrix, routes, dashboard information architecture, wireframes, acceptance criteria and roadmap.
- **Approval status:** Approved 2026-12-19.
- **Approved scope:** Portfolio/demo requirements and UX for Stock Management, Part Identification and Godown Location.
- **Gate:** Stage 5 requirements and UX approved.
- **Progression boundary:** This approval closes Stage 5; it does not authorize Stage 6 or implementation.

### Stage 6 - Technical architecture

- Define architecture, entities and relationships, tenant isolation, authentication and authorization, Supabase RLS, storage, server/client boundaries, validation, errors/logging, backup/recovery and deployment.
- Preferred stack: Next.js App Router, TypeScript, Supabase PostgreSQL/Auth/Storage.
- **Approval status:** Approved 2026-12-19.
- **Approved stack:** Next.js App Router with TypeScript.
- **Approved backend data services:** Supabase PostgreSQL and Supabase Auth.
- **Approved backend boundary:** Next.js server operations plus Supabase Row Level Security (RLS).
- **Approved workspace model:** A single demo workspace; no organization or tenant management.
- **Approved permissions:** Three-role permission model from the Stage 5 role matrix.
- **Approved data integrity:** Stock quantity changes and movement-history updates must be atomic.
- **Approved timezone convention:** Store timestamps in UTC and display business-facing times in Asia/Karachi (Pakistan Standard Time).
- **Open decision:** Duplicate location-label handling remains open.
- **Deferred deployment decisions:** Hosting provider, Supabase plan and account ownership remain deferred.
- **Gate:** Stage 6 technical architecture approved.
- **Progression boundary:** This approval closes Stage 6 and permits progression to Stage 7 planning or increment approval, but it does not authorize implementation to start.

### Stage 7 - Development

- Implement incrementally after mapping each feature's problem, behavior, pages, components, tables and policies.
- Use server-side validation and least-privilege authorization; protect secrets; handle loading, empty, success and error states; test normal and failure cases.
- **Increment 3 status:** Authentication Foundation implementation and manual testing reported complete; see [09-stage7-development.md](./discovery/09-stage7-development.md). This records completion only and does not infer increment authorization; Stage 7 and final MVP approval remain pending.
- **Increment 4 status:** Stock Management implementation and confirmed manual stock-journey testing complete; see [09-stage7-development.md](./discovery/09-stage7-development.md). This records completion only and does not infer authorization of remaining Stage 7 work or final MVP approval.
- **Increment 5 status:** Part Identification implementation and manual verification complete. The separate migration `20261220140000_increment5_stock_item_creation.sql` was successfully applied manually in Supabase. New parts start at quantity zero, duplicate primary identifiers are allowed with a warning and remain searchable, name search works for records with NULL primary identifiers, and the notes limit is verified at 500 characters. Existing stock quantities and movement history remained intact during manual testing. Lint, TypeScript and production build passed. Read-only security review: 13 PASS, 1 NOT VERIFIED; historical comparison of the Increment 4 migration could not be independently established because Git baseline/history was unavailable. This records completion only and does not infer authorization of remaining Stage 7 work or final MVP approval.
- **Increment 6 status:** Complete. Godown Location implementation, migration, lint/type/build checks, read-only security review and manual user testing are verified and recorded in [09-stage7-development.md](./discovery/09-stage7-development.md). Assigning, reassigning, and unassigning a stock item's primary location is performed exclusively through the Stock Management (`/stock`) workflow; location pages provide only location creation, editing, viewing, and searching, with no assignment controls. Permissions are: Owner/Manager has location create, edit, view, and stock-location assignment access; Warehouse/Godown Staff has the same location management and assignment permissions; Counter Staff has location view-only access and no location create, edit, or assignment permissions. Direct Supabase cleanup verification removed only six fictional `Fictional Side Mirror` stock records (`FM-TEST-001`) with quantity zero, no location assignment and zero movement history, plus two fictional `Test Warehouse` locations and one fictional `Validation Test` location; all three locations were empty before deletion. The four original fictional seed stock records remain, as do `Rack A-01` and `Rack B-01`. Git baseline/history verification remains unavailable, the application has no delete feature, and this completion record does not claim that Stage 7 as a whole is complete or authorize Increment 7.
- **Increment 7 status:** Implementation complete for the approved scope. Dashboard, part editing and the consolidated `/stock` routing are implemented. Supplied manual evidence confirms Owner/Manager and Counter Staff editing, duplicate identifiers, role-specific dashboard visibility, dashboard counts/search and existing stock quantities. The migration was executed successfully in the Supabase SQL Editor, and function existence, `SECURITY DEFINER = true`, authenticated execute permission and anonymous execute denial were verified. Direct movement-history and location-preservation before/after comparisons remain pending, as do direct anonymous and Warehouse/Godown Staff RPC invocation denial and concurrent duplicate-edit behavior. No automated test runner is configured. Increment 7 does not claim concurrency guarantees for duplicate identifiers.
- **Increment 7 routing clarification:** The existing consolidated `/stock` workflow remains the approved MVP route for part search, creation and editing; dedicated `/parts`, `/parts/new`, and `/parts/[id]` routes are not required.
- Gate: approve increments and the final MVP.

### Stage 8 - Testing, deployment and handover

- Test journeys, forms, authentication, authorization, isolation, stock, calculations, payments/returns if included, mobile/desktop and edge cases.
- Run lint/type/tests and document setup, environment variables, migrations, RLS, deployment, completed work, incomplete work, limitations and next steps.
- Gate: approve release or an explicit hold.

## Complete deliverable checklist

### Market discovery outputs

- [ ] Market and segment overview
- [ ] Competitor / alternative comparison
- [ ] Customer interview guide
- [ ] Workflow maps
- [ ] Problem register with evidence and confidence labels
- [ ] Prioritized opportunity list
- [ ] Recommended initial target segment and rationale

### Product planning outputs

- [ ] Product brief
- [ ] Target customer and buyer profile
- [ ] Validated problem statement
- [ ] Value proposition
- [ ] PRD
- [ ] MVP scope and exclusions
- [ ] User roles and permissions
- [ ] User journeys and page list
- [ ] Commercial validation plan
- [ ] Acceptance criteria

### Technical outputs

- [ ] Architecture document
- [ ] Database schema and migrations
- [ ] RLS and authorization policies
- [ ] Next.js application
- [ ] Reusable UI components
- [ ] Tests
- [ ] Setup and deployment documentation

## Remaining approval gates

1. **Current scope — Approved:** Canvas base plan and Stage 1 research only
2. **Stage 1 — Approved for Stage 2 discovery:** Wholesale B2B is the initial target segment; market validation remains pending
3. **Stage 2 — Completed with limited shop-specific discovery:** Interview guide and six workflow areas prepared and reviewed; progression to Stage 3 approved
4. **Stage 3 — Pending:** Approve validated problem priorities
5. **Stage 4 — Approved:** Product and commercial model approved for the portfolio/demo project; progression to Stage 5 is permitted
6. **Stage 5 — Approved:** Requirements and UX approved 2026-12-19; progression to Stage 6 is not yet authorized
7. **Stage 6 — Approved:** Architecture and security approved 2026-12-19; implementation remains unauthorized
8. **Stage 7 — In progress:** Increment 3, Increment 4, Increment 5, and Increment 6 completions are recorded; remaining development increments and final MVP approval are pending. Increment 6 is complete only as an increment record and does not close Stage 7.
9. **Stage 8 — Pending:** Approve release or an explicit hold
