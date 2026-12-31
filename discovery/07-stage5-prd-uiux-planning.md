# Stage 5: PRD and UI/UX Planning

**Status:** Stage 5 requirements and UX approved.

**Approval recorded:** 2026-12-19

**Approved demo choices:**
- One primary location per part.
- Owner/Manager, Counter Staff, and Warehouse/Godown Staff personas.
- Primary identifier is optional.
- Rack, bin, or area fields may be used only as generic demo terminology until field terminology is confirmed.

**Remaining open decision:** Duplicate location-label handling.

**Scope:** Limited internal portfolio/demo for the three approved modules:
1. Stock Management
2. Part Identification
3. Godown Location

This document does not authorize application code, database design, architecture, or technical implementation.

## 1. Evidence and assumptions

### Existing shop information

- **Observed at one shop:** The brother's shop is in Badami Bagh, Lahore.
- **Observed at one shop:** The shop primarily supplies retail spare-parts shops.
- **Observed at one shop:** Its customer reach includes Lahore and the surrounding area.

### Approved demo context

- The product is an internal shop-tool demonstration, not a validated SaaS or market-ready system.
- Fictional or clearly labeled sample stock data must be used.
- Live customer, supplier, financial, and inventory data are excluded.
- The approved MVP does not include payments, credit, invoices, returns, replacements, accounting, fitment certification, verified cross-references, branches, or multiple warehouses.

### Approved demo assumptions

- A simple quantity and one primary location label are sufficient for the demo's stock and retrieval workflow.
- Basic identifiers may include a descriptive name and an optional primary part number/SKU.
- Owner/manager, counter staff, and warehouse/godown staff are the proposed demo personas.
- Generic rack, bin, or area fields may be used as controlled demo terminology.

Actual shop roles, terminology, and duties remain unconfirmed. Duplicate location-label handling remains open.

## 2. Target users and personas

**Owner/manager demo persona**

- Reviews and maintains the parts and location data.
- Performs or approves stock changes in the demo.
- Needs fast search and a clear view of quantity and location.

**Counter staff demo persona**

- Finds a part and checks its basic quantity and primary identifier.
- Records a simple stock change.

**Warehouse/godown staff demo persona**

- Finds a part's assigned location.
- Confirms the location or retrieves it without changing identification or quantity.

These personas are proposed demo roles, not confirmed interview findings.

## 3. Roles and permissions

| Capability | Owner/Manager | Counter Staff | Warehouse/Godown Staff |
|---|---:|---:|---:|
| View parts, quantities, movements, and locations | Yes | Yes | Yes |
| Search and identify a part | Yes | Yes | Yes |
| Create or edit basic part details | Yes | Yes | No |
| Record stock in, stock out, or adjustment | Yes | Yes | No |
| Create or edit demo location records | Yes | No | Yes |
| Assign or change a part location | Yes | No | Yes |
| View demo-data status | Yes | Yes | Yes |

This matrix is a proposed MVP permission model for approval; actual authorization behavior belongs in Stage 6.

## 4. Essential workflows

### A. Identify a part

1. User opens the part search.
2. User searches by part name or optional primary identifier.
3. User opens a matching part record.
4. User confirms quantity, optional identifier, and assigned location.
5. If no match exists, the user can open the create-part form.

### B. Add or maintain a part

1. Owner or counter staff opens Add Part.
2. User enters required demo fields and optional identifiers or notes.
3. System validates the entry.
4. User saves and receives a clear success or error state.

### C. Record a stock change

1. Owner or counter staff opens a part.
2. User selects Stock In, Stock Out, or Adjustment.
3. User enters quantity and a short reason.
4. System validates the resulting quantity and required reason.
5. User confirms the change.
6. System records the movement and updates the displayed quantity.

### D. Assign or find a godown location

1. Owner or warehouse staff creates or selects a controlled demo location.
2. User assigns it to a part.
3. Warehouse staff searches the location or parts screen.
4. User views the part and location together.

## 5. Functional requirements

### Stock Management

- Display current demo quantity for a part.
- Allow Stock In, Stock Out, and Adjustment movements.
- Record movement type, quantity, reason, and date/time for the demo.
- Prevent a stock-out or resulting adjustment from producing a negative quantity.
- Display movement history for the selected part.
- Do not calculate or display sales, purchase cost, profit, credit, or payment balances.

### Part Identification

- Create and edit a part with a required descriptive name/label.
- Allow an optional primary part number/SKU and optional notes.
- Search by name or primary identifier.
- Prevent an identifier from being silently copied or interpreted as a fitment claim.
- Do not include vehicle compatibility or cross-reference fields unless separately approved.

### Godown Location

- Create and view simple demo locations using a required location label.
- Optionally support a generic location label with rack, bin, or area fields only if field terminology is confirmed.
- Assign at most one primary location to a demo part.
- Search for a location and list the parts assigned to it.
- Do not model branches or multiple warehouses.

## 6. Required screens

| Screen/route | Purpose |
|---|---|
| `/` Dashboard | Search, module shortcuts, and a concise demo summary |
| `/stock` Consolidated part workflow | Search, create and edit basic parts; view quantity, location and movement history; record stock movements |
| `/locations` Location List | View and manage controlled demo location records |
| `/locations/[id]` Location Detail | View the location and assigned parts |

**Consolidated routing clarification:** `/stock` is the approved MVP route for part search, creation and editing. Dedicated `/parts`, `/parts/new`, and `/parts/[id]` routes are not required for this MVP. Part editing is available within the `/stock` workflow, with quantity remaining read-only and changes continuing through the approved stock-movement operation.

## 7. Dashboard and page behavior

- Prioritize a prominent part search.
- Show only simple demo counts: number of part records, number of location records, and recent stock movements.
- Do not show inventory value, profit, overdue balances, or sales metrics.
- Clearly show `Demo data` or `Fictional sample data` in the interface.
- Use one visible primary action per detail/list screen where practical.
- Use clear empty, loading, success, and error states.
- Dashboard quick actions follow the approved role matrix:
  - Owner/Manager: Add Part, Find Location, Record Stock Change
  - Counter Staff: Add Part, Find Location, Record Stock Change
  - Warehouse/Godown Staff: Find Location only

## 8. Validation and error states

| Area | Requirement |
|---|---|
| Part name | Required; trim whitespace; no silent duplicate creation |
| Primary identifier | Optional; search and display exactly as entered; do not infer fitment |
| Quantity | Whole number; cannot be negative |
| Stock movement | Quantity greater than zero; reason required; Stock Out and negative result are rejected |
| Adjustment | A reason is required; resulting quantity must remain zero or greater |
| Location label | Required; whitespace-only values rejected; duplicate policy requires approval |
| Part/location assignment | Part and location must exist; assignment is shown consistently |
| Part not found | Display an empty state with Add Part action |
| Unsaved changes | Confirm before navigation if browser behavior makes this practical |
| Consequential changes | Confirm stock removal and stock adjustment before saving |
| Demo data | Loading and success views must retain a visible sample-data label |

## 9. Non-functional requirements

- Usable on a normal desktop/laptop and readable on mobile for search and retrieval.
- Accessible form labels, keyboard focus, clear status text, and readable contrast.
- Fast text search for a small demo dataset.
- No live customer, supplier, payment, or inventory data.
- No financial or accounting calculations.
- Preserve movement history; do not silently overwrite a prior stock change.
- Use clear, non-technical error messages.
- Hide unauthorized actions in the interface, without relying on UI hiding for authorization.

## 10. Low-fidelity wireframe plan

**Dashboard**

- Header: product name and `Demo data` label
- Prominent search field
- Quick actions: Add Part, Find Location, Record Stock Change
- Simple cards: Parts, Locations, Recent movements

**Part List**

- Search field
- Optional text filter for location
- Table/card rows: Name, Primary Identifier, Quantity, Location
- Add Part button

**Part Detail**

- Header: Part name and demo identifier
- Summary: Quantity and location
- Actions: Edit details, Record stock, Change location
- Stock movement history

**Location Detail**

- Header: Location label
- Assigned parts list with name, identifier, quantity
- Back to Location List action

## 11. Acceptance criteria

- User can create a demo part with name, optional identifier, opening quantity, and location.
- User can search and open a part by name or primary identifier.
- Stock In increases quantity and creates a visible movement record.
- Stock Out decreases quantity and creates a visible movement record.
- Stock Out or Adjustment cannot result in a negative quantity.
- Adjustment requires a reason and confirms before saving.
- User can create or select a simple location and assign it to a part.
- Location detail lists all parts assigned to that location.
- Unauthorized role actions are unavailable in the demo workflow.
- Empty, loading, success, validation, and not-found states are visible and understandable.
- No excluded module, calculation, or live-data claim appears in the MVP.

## 12. MVP roadmap

1. **Part master and search:** Name, optional primary identifier, notes, and part detail.
2. **Location model:** Controlled demo locations and part-to-location assignment.
3. **Basic stock changes:** In, out, adjustment, validation, and movement history.
4. **UX review:** Roles, dashboard, responsive layouts, and acceptance-state checks.

This is a requirement sequence, not authorization to begin implementation.

## 13. Explicit exclusions

- Sales invoices and sales calculations
- Purchasing and supplier accounting
- Customer credit, payments, and balances
- Returns and replacements
- Profit, margin, expenses, and inventory valuation
- Fitment or compatibility certification
- Verified cross-reference or alternate-part databases
- Branches and multiple warehouses
- Multi-tenant organization management
- Live business data
- Commercial or market-readiness claims

## 14. Stage 5 approval result

Approved:

1. The three-module functional scope and explicit exclusions.
2. The proposed Owner/Manager, Counter Staff, and Warehouse/Godown Staff personas and permission matrix.
3. The essential workflows and required page inventory.
4. The low-fidelity information architecture and wireframe plan.
5. The acceptance criteria and four-step requirement roadmap.
6. One primary location per part.
7. Optional primary identifiers.
8. Generic rack, bin, or area demo fields.

Still open:

- Duplicate location-label handling.

## Phase 5 approval addendum - Selling-price foundation

**Approved by the project owner:** 2026-12-26
**Scope of this addendum:** Stage 1 database and current-price foundation only. It does not approve implementing sales invoices or payments in this step.

- A stock item may have one current default selling price denominated in PKR.
- The price is nullable; existing and new parts may remain without a price until set.
- Owner/Manager and Counter Staff may set or update the current price. Warehouse/Godown Staff may view it but may not change it.
- Sales must use the current part price without a per-sale price override.
- Customer-specific price levels are out of scope.
- When invoice records are added in a later stage, each issued invoice line must preserve its own price snapshot; later changes to the part's current price must not rewrite issued invoices.

This addendum supersedes the earlier sales-related exclusions only for the selling-price foundation above. Other sales functionality remains unapproved until separately scoped.
