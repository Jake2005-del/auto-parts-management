# Canvas Base Plan Gap Audit

## Scope of audit

- [AGENTS.md](./AGENTS.md)
- [PROJECT-BASE-PLAN.md](./PROJECT-BASE-PLAN.md)
- `.github/extensions/pakistan-auto-spares-plan/extension.json`
- `.github/extensions/pakistan-auto-spares-plan/extension.mjs`
- `.github/extensions/pakistan-auto-spares-plan/plan.html`

No market research documents were created.

## Approval-gate audit findings

| Requirement | Present / Missing / Partial | Relevant file and section | Required correction |
|---|---|---|---|
| Gate statuses stored durably | Present | `extension.mjs`: private `extension-data/pakistan-auto-spares-plan/plan-state.json` state store | Harden shape and scope validation |
| `/api/state` exists and is usable | Present | `extension.mjs`: embedded HTTP server `GET /api/state` | Continue to return persisted state safely |
| `/api/gate` exists and is usable | Present | `extension.mjs`: embedded HTTP server `POST /api/gate` | Reject unknown gates, invalid statuses and oversized payloads |
| Canvas APIs support endpoints | Present | `open()` creates same-origin loopback HTTP server; `openCanvas` invokes it | No endpoint change required |
| Status persists across close/reopen | Present after persistence validation | `plan-state.json` and private extension data | Verify by live action test |
| Gate errors handled | Partial -> repaired | `plan.html`: gate update; `extension.mjs`: CanvasError/write failures | Display UI errors and return safe JSON/Canvas errors |
| Scope gate protected | Partial -> repaired | `plan.html` disabled scope select; `extension.mjs` scope rejection and enforced read scope | Enforce scope in every read/write path |
| Initial gate statuses | Present | `defaultState`: scope approved; stages 1-8 pending | Preserve and verify |

## Deliverable checklist audit

| Requirement | Present / Missing / Partial | Relevant file and section | Required correction |
|---|---|---|---|
| Market and segment overview | Present in Stage 1 checklist | `PROJECT-BASE-PLAN.md`: Stage 1; `plan.html`: Stage 1 | Keep for future sourced research |
| Competitor / alternative comparison | Present | Both Stage 1 sections | Keep; require source verification |
| Customer interview guide | Present | Stage 2 and deliverable checklist | Expand future guide only after discovery approval |
| Workflow maps | Present | Stage 2 and deliverable checklist | Expand after segment confirmation |
| Problem register with evidence/confidence | Present | Stage 3 and detailed requirements | Include all AGENTS.md problem-record fields |
| Prioritized opportunity list | Present | Stage 3 | Retain prioritization criteria |
| Recommended target segment/rationale | Present | Stage 3/Stage 1 direction | Stage 1 must compare before approval |
| Product brief | Present | Stage 4 and deliverable checklist | No correction |
| Target customer/buyer profile | Present | Stage 4 and deliverable checklist | Include primary roles and buyer |
| Validated problem statement | Present | Stage 4 requirements | No correction |
| Value proposition | Present | Stage 4 requirements | No correction |
| PRD | Present | Stage 5 and deliverable checklist | No correction |
| MVP scope and exclusions | Present | Stage 4/Stage 5 and deliverable checklist | No correction |
| Roles and permissions | Present | Stage 5 and deliverable checklist | No correction |
| Journeys and page list | Present | Stage 5 and deliverable checklist | Include existing/proposed workflow |
| Commercial validation plan | Present | Stage 4 and deliverable checklist | No correction |
| Acceptance criteria | Present | Stage 5 and deliverable checklist | No correction |
| Architecture document | Present | Stage 6 and deliverable checklist | No correction |
| Database schema and migrations | Present as future output, not implementation | Stage 6 and technical checklist | Remains unapproved for creation |
| RLS/authorization policies | Present as future output, not implementation | Stage 6 and technical checklist | Remains unapproved for creation |
| Next.js application | Present as future output, not implementation | Stage 7 and technical checklist | Remains unapproved |
| Reusable UI components | Present as future output, not implementation | Stage 7 and technical checklist | Remains unapproved |
| Tests | Present as future output, not implementation | Stage 7/8 checklists | Remains unapproved |
| Setup/deployment documentation | Present | Stage 8 and technical checklist | Remains unapproved |
| Stage 1 source/date/assumptions/open questions | Missing/partial -> repaired | `PROJECT-BASE-PLAN.md`: Stage requirements; `plan.html`: Stage 1 controls | Added explicit source, date, assumption and unresolved-question tracking |
| Evidence-confidence methodology | Missing/partial -> repaired | Stage 1 research controls | Added the five evidence labels |
| Stage 2 detailed workflow areas | Partial -> repaired | Detailed Stage 2 requirements | Added complete relevant workflow and interview areas |
| Stage 3 problem-record fields | Partial -> repaired | Detailed Stage 3 requirements | Added full record and ranking fields |
| Stage 4 commercial details | Partial -> repaired | Detailed Stage 4 requirements | Added buyer, roles, onboarding, support, sales and risks |
| Stage 5 detailed UX requirements | Partial -> repaired | Detailed Stage 5 requirements | Added all PRD, journey, NFR, route, wireframe and dashboard requirements |
| Stage 6 architecture/security details | Partial -> repaired | Detailed Stage 6 requirements | Added entities, tenant, RLS, storage, boundaries, backup, recovery and deployment |
| Stage 7 engineering controls | Partial -> repaired | Detailed Stage 7 requirements | Added incremental implementation, secret, validation and failure-state controls |
| Stage 8 testing/handover details | Partial -> repaired | Detailed Stage 8 requirements | Added full test and handover checklist |
| Main risks, unresolved questions and sources tracking | Missing/partial -> repaired | Base plan, Stage 1 and Stage 4 controls | Track during future stages; no fabricated findings |

## Defect disposition

The previous plan did not contain a complete gap report. It also lacked some explicit future-stage controls and did not visibly expose gate update errors. It did not validate every persisted gate shape or enforce `scope = approved` on every read. These defects are corrected in the implementation and synchronized mirror.

## Repair verification

- `node --check` passed for `extension.mjs`.
- `extension.json` parsed successfully as JSON.
- Extension reload completed and the Canvas reported ready.
- Canvas capabilities and the `set_gate_status` action were discovered.
- The live Canvas changed `stage-1` to `approved`, rejected scope/status/unknown-gate updates, and reopened while the approved status remained.
- Direct HTTP verification confirmed `GET /api/state`, `POST /api/gate`, root page delivery, valid updates and `400` rejection responses.
- The state file persisted the reset baseline: scope `approved`; stages `1-8` `pending`.
- Scope is disabled in the UI and rejected by both HTTP and Canvas action handlers.
- All required workspace files existed after repair.
