# Stage 3: Problem Register and MVP Priority

**Scope:** Limited portfolio/demo review of the brother's shop workflow evidence in Badami Bagh, Lahore. No interviews or external field observations were conducted.

**Validation status:** No shop problem has been independently validated. No interviews or direct workflow validation were conducted. The items below are possible demo scenarios derived only from unresolved workflow areas, not evidence-backed business priorities. They must not be presented as market-wide problems or proof of customer demand.

## Existing evidence and assumptions

### Existing shop information / user-provided

- The shop primarily supplies retail spare-parts shops.
- Its observed customer reach includes Lahore and surrounding areas.

### Reported but unverified

- Retail shops may place or purchase orders multiple times per week.

### Unknown

- Actual ordering, identification, retrieval, stock, purchasing, credit/payment and return processes.
- Problem frequency, impact, affected roles and current workarounds.
- Whether repeated activities occur in the observed shop and whether they cause avoidable loss or delay.

## Candidate Problems for Portfolio/Demo MVP

None of P1-P5 is a confirmed shop problem. Each remains a hypothesis with unknown evidence, impact, and current process.

| ID | Problem (no software solution) | Affected user | Workflow stage | Current method | Likelihood / evidence | Impact | Existing workaround | Open questions |
|---|---|---|---|---|---|---|---|---|
| P1 | Identifying the correct part may require repeated checking or clarification. | Counter staff, owner | Product identification | Unknown; no shop record or observation | Hypothesis; none of the identification method is established | Unknown: may affect time or wrong-item risk | Unknown | What identifiers and recent difficult examples are used? |
| P2 | Locating an identified part in the shop or godown may take additional checking. | Counter and warehouse staff | Stock retrieval | Unknown | Hypothesis; location practices are unknown | Unknown: may affect counter delay or order fulfilment | Unknown | How is stock location recorded and shortages handled? |
| P3 | Stock quantities may become inconsistent across purchases, sales, adjustments and stocktakes. | Owner, counter and warehouse staff | Stock recording | Unknown; informal records are possible but unverified | Hypothesis; stock-recording method is unknown | Unknown: may cause stock errors or lost sales | Unknown | What current record is used and when do discrepancies occur? |
| P4 | Customer credit, partial payments or supplier balances may require separate manual checking or reconciliation. | Owner, counter staff | Payments and credit | Unknown | Hypothesis; credit and payment methods are unknown | Unknown: may affect collection or balance accuracy | Unknown | Is credit offered, and how are balances and partial payments currently checked? |
| P5 | Sale returns or replacements may not be consistently reflected in stock and account records. | Owner, counter staff | Returns and replacements | Unknown | Hypothesis; return practices are unknown | Unknown: may cause stock, refund or balance errors | Unknown | When does a return occur, who approves it, and how are records corrected? |

## Proposed demo implementation order

This is only a proposed implementation order for a portfolio/demo, not a verified business-impact ranking.

| ID | Business impact | Likelihood | MVP feasibility | Proposed demo implementation order |
|---|---|---|---:|---|
| P3 | Unknown but potentially high for stock accuracy | Unknown | High: transaction and quantity history can be demonstrated | 1 |
| P1 | Unknown but potentially high for fulfilment accuracy | Unknown | High: identifiers and search can be demonstrated | 2 |
| P2 | Unknown but potentially linked to fulfilment delay | Unknown | Medium: requires a controlled location model | 3 |
| P4 | Unknown; customer credit is not confirmed | Unknown | Medium: balance calculations are feasible but rules are unknown | 4 |
| P5 | Unknown; returns are not confirmed | Unknown | Medium/low: eligibility and adjustment rules are unknown | 5 |

## Recommended small MVP problem scope

For a portfolio/demo, include only the following bounded hypothesis scope:

1. Record parts with identifiers and basic stock quantity.
2. Demonstrate stock-in and stock-out transactions for purchases and sales.
3. Record a simple stock discrepancy or adjustment with an explanation.
4. Demonstrate basic customer-balance and partial-payment calculations only as fictional demo data.

Exclude:

- Claims of validated customer demand or willingness to pay.
- Real customer or supplier financial records.
- Return eligibility rules until confirmed.
- Branch, warehouse, purchase-cost or profitability workflows unless separately approved.

## Stage 3 exit condition

The output is suitable for review as a prioritized list of hypotheses, but the priorities are not validated problems. Do not proceed to product or commercial decisions until the Stage 3 approval gate is used to approve the selected priorities.
