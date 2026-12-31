# AgentBox Product Requirements Document

| Field | Value |
| --- | --- |
| Version | 5.2 |
| Date | 2026-12-31 |
| Status | Draft for review. Not accepted. |
| Governs | All AgentBox product and engineering work after acceptance |
| Previous PRD | The March 2026 app-builder PRD is kept at `docs/PRD-app-builder-2026-03.md` |
| Review standard | A product reviewer and an engineering reviewer can accept or reject each requirement, each phase, and the final release from this document alone |

A requirement is unmet until its verification passes. Code in the repository is not verification. A phase is unfinished until every item in that phase Definition of Done is checked.

---

## 1. Why this document exists

AgentBox must take a client request that could be posted on Upwork, return one quote with exact expectations, collect the full price, and return the checked deliverable by the quoted time.

This PRD is the build contract. It states:

- the finished product
- the requirements
- the data and state the system must keep
- the Definition of Done for every phase, including the last phase
- the gap between the current system and that contract

---

## 2. Goals and success measures

| ID | Goal | Measure | Pass |
| --- | --- | --- | --- |
| GOAL-01 | Every complete request gets a quote | Share of complete requests that receive a stored quote | 100% in the phase test set |
| GOAL-02 | Price is deterministic | Quoted price equals hours × stored rate card, rounded to the nearest dollar | 100% of quotes in the phase test set |
| GOAL-03 | Expectations are agreed before work | Work starts only after accept and full payment | 100% of paid jobs |
| GOAL-04 | Delivery is checked | A job is delivered only when every acceptance check passed | 100% of delivered jobs |
| GOAL-05 | Return time is kept or marked | Every delivered job is on time, or marked late | 100% of delivered jobs |
| GOAL-06 | The product fulfills the work | At G10, every request type has a passing product-fulfilled live job | 15 of 15 request types |

---

## 3. Users

**Client.** Submits the request, reviews the quote, pays, and receives the deliverable.

**Operator.** Fulfills a paid job while that request type has not passed its category gate. Sees the quote, source material, return time, and acceptance checks. Uploads the deliverable.

**System.** Issues the quote, enforces payment, runs acceptance, stores the job record, and notifies the client.

---

## 4. Use cases

### UC-01 Writing quote and delivery

Request: "Write a one-page bakery menu that lists prices."

1. System classifies the request as writing.
2. System reads the writing rate, $25.00, from the stored rate card.
3. Hours = 2. Price = $50.00.
4. Quote shows deliverable, checks, hours, rate, price, and return rule.
5. Client accepts and pays $50.00.
6. Return time = paid-at + 2 hours.
7. Deliverable is a downloadable menu. Every check is marked. Job becomes `delivered` only if every check passed.

### UC-02 Incomplete request

Request: "Translate this." No source text and no target language.

1. System does not issue a quote.
2. System asks for the source and the target language.
3. After both are supplied, UC flow continues.

### UC-03 Revision of quote

1. Client requests a change to a shown quote.
2. System stores a new quote.
3. The previous quote cannot be accepted or paid.

### UC-04 Software delivery

Request: "Build a booking website that saves appointments."

1. Quote names a URL, the booking flow, and saved data.
2. After payment, the client can open the URL.
3. A saved appointment is still present after reload.
4. Browser-only storage fails acceptance.

### UC-05 Team fulfillment before the category gate

1. A paid writing job arrives before G4 has passed.
2. The job appears in the operator queue.
3. The operator uploads the document.
4. The same acceptance checks run.
5. The category remains a named gap until a product-fulfilled job passes G4.

### UC-06 Deck generator

Request: "Make a 10-slide investor deck for a bakery booking product."

1. System classifies the request as a deck.
2. System reads the presentation-design rate, $25.00, from the stored rate card.
3. Hours = 4. Price = $100.00.
4. Quote names the deck, the slide count, and the file the client can open.
5. Client accepts and pays $100.00.
6. The product returns the deck package and an openable deck file, including PPTX when the quote names PPTX.
7. The deck contains the quoted slides. Every check is marked. The job becomes `delivered` only if every check passed.

---

## 5. Scope

In scope: quoting, payment, fulfillment, acceptance, delivery, team fulfillment for ungated categories, and the records those steps require. These existing capabilities remain in the product and are not removed:

- Pitch deck generator
- PRD Studio
- Growth lab ICE scoring
- Shopify and 3D render integration
- VEQI measurement
- Capability agent skills

Out of scope:

- Upwork bidding, proposals, or freelancer profiles
- A monthly hosting subscription as the product price
- Licensed legal representation
- Recurring work beyond the period and volume named on the quote
- Changing an accepted quote except by issuing a new quote

---

## 6. Decisions

### 6.1 Locked

| Decision | Rule |
| --- | --- |
| Quote accuracy | The agent quote is treated as correct until calibration changes the hour rules. |
| Capacity | Capacity is treated as available until a later adjustment changes return times. |
| Payment | Full quoted price, up front. |
| Quoting scope | Every request that can be posted on Upwork today gets a quote. |
| Short-term fulfillment | The team fulfills a paid quote when the product cannot yet produce that deliverable. |
| Long-term fulfillment | The product fulfills the same range. |
| Time zone | America/Los_Angeles. |
| Pricing source | The stored AgentBox rate card. Quote time does not look up Upwork. |

### 6.2 Proposed, not locked

These rules are written so the phases can be reviewed. They are not agreed until G0 accepts them or replaces them.

| Proposal | Rule |
| --- | --- |
| Included revision | One revision inside the quoted scope. |
| Late remedy | If still undelivered 24 hours after return-at, the client may take a full refund. |
| Failed-delivery remedy | If the included revision still fails a check, the client may take a full refund. |

---

## 7. Pricing

Price is never taken from model tokens, hosting fees, or a client-typed amount.

1. Classify the request.
2. Read the hourly rate from the stored rate card.
3. Estimate specialist hours from section 7.3.
4. Price = hours × rate, rounded to the nearest dollar.
5. Minimum price = one hour at that rate.
6. Show request type, hours, rate, and price.

Launch rate card version: `rate-card-2026-12-31`.

| Request type | Hourly rate | Cents | Base hours |
| --- | --- | --- | --- |
| Writing | $25.00 | 2500 | 2 |
| Translation | $17.50 | 1750 | 2 |
| Sales and marketing | $15.50 | 1550 | 4 |
| Data science and analytics | $29.50 | 2950 | 4 |
| Web, mobile, and software | $25.00 | 2500 | 8 |
| AI and machine learning | $29.50 | 2950 | 6 |
| Design and creative | $22.50 | 2250 | 4 |
| Deck | $25.00 | 2500 | 4 |
| Video, photo, and 3D | $22.50 | 2250 | 6 |
| Admin support | $10.00 | 1000 | 2 |
| Customer service | $10.00 | 1000 | 3 |
| Accounting and consulting | $17.50 | 1750 | 4 |
| IT and networking | $35.00 | 3500 | 4 |
| Engineering and architecture | $22.50 | 2250 | 6 |
| Legal | $55.00 | 5500 | 3 |

Specialty overrides:

| Specialty | Cents |
| --- | --- |
| Translation and localization | 1850 |
| Digital marketing | 1650 |
| Data analysis | 3250 |
| Web development | 2750 |
| Mobile development | 2250 |
| AI apps and integration | 3250 |
| Graphic, editorial, and presentation design | 2500 |
| Branding and logo design | 2500 |
| Product design | 3000 |
| Video and animation | 1850 |
| 3D modeling and CAD | 2250 |
| Virtual assistance | 850 |
| Data entry | 800 |
| Accounting and bookkeeping | 1500 |
| Financial planning | 4500 |
| DevOps and solution architecture | 4250 |
| Corporate and contract law | 6000 |

A photo request uses 2250 cents. A mixed request is priced per deliverable, and the quote total is the sum.

### 7.3 Hour rules

Base hours apply to one standard deliverable, source material provided, one delivery.

| Condition | Hours added |
| --- | --- |
| Each additional 1,500 words, or fraction, for writing or translation | +1 |
| Each additional target language | + base translation hours |
| Each additional campaign asset | +4 |
| Each additional 5,000 data rows, or fraction | +2 |
| Each additional software screen above 5 | +1 |
| Each additional design asset | +4 |
| Each additional 5 deck slides above 10, or fraction | +1 |
| Each additional 60 seconds of video, or fraction | +3 |
| Each additional 20 photos, or fraction | +2 |
| Each additional support thread above 20 | +0.1, then round quote hours up to the next 0.5 |
| Required source material missing | Do not quote. Ask for the material. |

Hours are stored to one decimal place. A quote is never issued at zero hours.

The launch rates were written into this card once. The published category figures used to set them are not a quoting step. A later card revision changes new quotes only.

Binding return time = paid-at + quoted specialist hours. The quote shows the return time that applies if payment succeeds when the quote is shown, and states that the clock starts at payment.

---

## 8. Quote contract

A quote is valid only when every field below is present and stored.

| Field | Rule |
| --- | --- |
| `quoteId` | Stable id |
| `restatedRequest` | Client request in plain language |
| `requestType` | One type, or one line per type |
| `deliverable` | Exact result and format |
| `included` | What the price covers |
| `excluded` | What the price does not cover |
| `acceptanceChecks` | 2 to 5 checks a person can mark by opening the deliverable |
| `assumptions` | Gaps filled by the quote |
| `specialistHours` | From section 7.3 |
| `hourlyRateCents` | From the stored rate card |
| `rateCardVersion` | Card version used |
| `priceCents` | Hours × rate, nearest dollar, minimum one hour |
| `quotedAt` | Time the quote was stored |
| `returnRule` | Return time = paid-at + specialist hours, America/Los_Angeles |
| `paymentDue` | Full price, up front |

Invalid check example: "The work is high quality."  
Valid check example: "The menu lists a price for every item."

---

## 9. Job record and state

### 9.1 Job record

Each job stores:

`jobId`, `clientId`, `requestText`, `attachments`, `state`, `quote`, `paymentId`, `paidAt`, `returnAt`, `fulfiller` (`team` or `product`), `deliverable`, `acceptanceResults`, `deliveredAt`, `late`, `quotedHours`, `actualHours`, `notices`.

### 9.2 States and transitions

| From | Event | To |
| --- | --- | --- |
| none | quote stored | `quoted` |
| `quoted` | client declines | `declined` |
| `quoted` | client requests a change | `quoted`, with a new quote id |
| `quoted` | client accepts | `accepted` |
| `accepted` | full payment succeeds | `paid` |
| `paid` | fulfillment starts | `in_progress` |
| `in_progress` | a check fails and the included revision remains | `in_revision` |
| `in_progress` or `in_revision` | every check passes and the client can open the deliverable | `delivered` |
| `delivered` | delivered-at is later than return-at | `delivered` with `late = true` |
| `in_progress` or `in_revision` | fulfillment stops, or the included revision still fails | `failed` |
| `failed`, or undelivered 24 hours after return-at | refund issued | `refunded` |

Illegal transitions are rejected and logged. A `failed` job is never displayed as `delivered`.

---

## 10. Requirements

Each requirement lists the phase that must satisfy it, the acceptance check, and the verification method.

### 10.1 Intake and classification

| ID | Phase | Requirement | Acceptance | Verification |
| --- | --- | --- | --- | --- |
| REQ-IN-01 | G1 | Accept a request in the client's own words, with no category selected. | A complete request produces a quote or a clarifying question. | Live job |
| REQ-IN-02 | G1 | Store attached files, links, and examples, and name them on the quote. | The stored job contains the attachment, and the quote names it. | Live job |
| REQ-IN-03 | G1 | Ask only for missing inputs required by section 11. | An incomplete request gets no quote and a question for the missing input. | Live job |
| REQ-CL-01 | G1 | Assign one request type, or one line per named deliverable. A deck, pitch, presentation, or slide request is classified as Deck. | The classification examples in section 4, including UC-06, and REQ-CL-01 tests pass. | Automated test and live job |
| REQ-CL-02 | G1 | Use the specialty rate when the request matches a specialty row. | "Build a website" uses 2750 cents. | Automated test |
| REQ-CL-03 | G1 | Classify and quote with no model key configured. | A live request with the model key absent returns a complete quote. | Live job |

### 10.2 Quote

| ID | Phase | Requirement | Acceptance | Verification |
| --- | --- | --- | --- | --- |
| REQ-QU-01 | G1 | Store and show every field in section 8. | Saved quote and quote screen both contain every field. | Live job |
| REQ-QU-02 | G1 | Price only from section 7 and the stored rate card. | A 2-hour writing quote is 5000 cents. No token price. No Upwork lookup. | Automated test and live job |
| REQ-QU-03 | G1 | Client can accept, revise, or decline. | Each action changes state as section 9.2 requires. | Live job |
| REQ-QU-04 | G1 | A revision stores a new quote. The previous quote cannot be paid. | Payment against the previous price is rejected. | Live job |
| REQ-QU-05 | G1 | Store the quote before showing it. | Reload shows the same quote id and price. | Live job |
| REQ-QU-06 | G1 | Reject a quote whose checks are missing, too many, or not markable from the deliverable. | An invalid check is rewritten before the quote is shown. | Automated test |
| REQ-UI-01 | G1 | Quote screen shows every section 8 field, plus accept, change, and decline, before accept. | A reviewer can read each item on the screen. | Live UI check |

### 10.3 Payment

| ID | Phase | Requirement | Acceptance | Verification |
| --- | --- | --- | --- | --- |
| REQ-PAY-01 | G2 | Do not start work until the full quoted price is paid. | An accepted unpaid quote produces no deliverable. | Live job |
| REQ-PAY-02 | G2 | Charge exactly `priceCents` from the stored quote. | Any other amount is rejected. | Live job |
| REQ-PAY-03 | G2 | Set return-at to paid-at plus specialist hours. | The job record shows that calculation. | Live job |
| REQ-PAY-04 | G2 | Production payment enforcement is on before a real client is charged. | With enforcement on, fulfillment does not start without successful payment. | Config check and live job |

### 10.4 Fulfillment, acceptance, team, notices

| ID | Phase | Requirement | Acceptance | Verification |
| --- | --- | --- | --- | --- |
| REQ-FU-01 | G4–G9 | Produce the deliverable named on the quote, in the required format. | The delivered artifact matches the quote. | Live job |
| REQ-FU-02 | G3 | Mark the fulfiller `team` or `product`. | The job record names the fulfiller. | Live job |
| REQ-FU-03 | G4–G8 | Reject a text stand-in when the required deliverable is a design file, media file, or URL. | A design delivery that is only text fails. | Live job |
| REQ-FU-04 | G7 | Software delivery is an openable URL. Saved data survives reload when quoted. | Reload shows the saved record. Browser-only storage fails. | Live job |
| REQ-FU-05 | G9 | Return every deliverable named on a mixed quote. | Each named artifact is present. | Live job |
| REQ-FU-06 | G3 | Allow one revision inside the quoted scope. | First failed check sets `in_revision`. A second failure sets `failed`. | Live job |
| REQ-AC-01 | G3 | Mark every check passed or failed on delivery. | The delivery record lists each check and result. | Live job |
| REQ-AC-02 | G3 | Do not mark `delivered` while any check fails. | A forced failed check leaves the job not delivered. | Live job |
| REQ-AC-03 | G3 | Revise and recheck a failed check unless scope changes. | History shows fail, revision, and later result. | Live job |
| REQ-AC-04 | G3 | Mark the job late when delivered-at is later than return-at. | The late flag is set. | Live job |
| REQ-AC-05 | G3 | Apply the late and failed remedies in section 6.2 once those remedies are locked. | The job can reach `refunded` under the locked rule. | Live job |
| REQ-TM-01 | G3 | Show ungated paid jobs in the operator queue with quote, source, return time, and checks. | An operator can open the job and see those fields. | Live UI check |
| REQ-TM-02 | G3 | Run the same acceptance checks on an operator upload. | A failing upload does not mark the job delivered. | Live job |
| REQ-TM-03 | G3 | Team fulfillment does not pass a category gate. | The category stays a named gap. | Phase record |
| REQ-NT-01 | G3 | Notify the client when the quote is ready, payment succeeds, the job is delivered, and the job is late. | Each event creates a client-visible notice. | Live job |
| REQ-RE-01 | G3 | Store the full job record in section 9.1. | The record can be read back. | Live job |
| REQ-RE-02 | G3 | Store quoted hours and actual hours after completion. | The calibration fields are present. | Live job |

### 10.5 Non-functional

| ID | Phase | Requirement | Acceptance | Verification |
| --- | --- | --- | --- | --- |
| REQ-NF-01 | G1 | Show the quote without waiting on fulfillment. | Quote time and fulfillment time are stored separately. | Live job |
| REQ-NF-02 | G2 | Only the job owner can read, pay, or receive the job. | A different user is refused. | Live job |
| REQ-NF-03 | G2 | An accepted quote does not change. | A later rate-card revision leaves the accepted quote unchanged. | Automated test |
| REQ-NF-04 | G3 | A fulfillment failure stores the reason and a non-delivered state. | The job is `failed` or `in_revision`. | Live job |
| REQ-NF-05 | G1 | Quote screen shows price, hours, rate, return time, deliverable, and checks before accept. | Those fields are visible. | Live UI check |
| REQ-NF-06 | Every phase | Tests cover every path touched in the phase, and the live job is still required. | The phase record lists tests and the live job id. | Phase record |

---

## 11. Category specifications

If a required input is missing, the system asks for it and does not issue the quote. Default format is used when the client does not name a format.

| ID | Type | Required inputs | Default deliverable | Default checks | Fails when |
| --- | --- | --- | --- | --- | --- |
| REQ-CAT-WR | Writing | Topic, audience, length, format | Markdown or the named format | The document addresses the request. The named format opens. | Missing, empty, wrong format, or a check fails |
| REQ-CAT-TR | Translation | Source, target language, format | File in the target language | The language matches. The source content is present in translation. | Wrong language or format, or a check fails |
| REQ-CAT-MK | Marketing | Named asset, offer, audience | Each named asset file | Every named asset is present. | A named asset is missing |
| REQ-CAT-DA | Data | Source data, question | Cleaned CSV plus analysis | Figures match the cleaned data. | Dataset or analysis missing, or figures do not match |
| REQ-CAT-SW | Software | User flow, whether data is saved | Openable URL | The quoted flow works. Saved data survives reload when required. | URL fails, flow fails, or storage is browser-only |
| REQ-CAT-AI | AI | Task, how the client will run it | Runnable system plus run steps | The client can run it. | The client cannot run it |
| REQ-CAT-DE | Design | Asset type, brand constraints if supplied | Named design file, SVG allowed only when the quote names SVG | The file opens as the named format. | Delivery is text, or the file does not open |
| REQ-CAT-DK | Deck | Topic, audience, slide count, and format | Deck package plus an openable deck file. PPTX when the quote names PPTX. | The deck opens. It contains the quoted slide count. Each quoted slide is present. | The deck is missing, does not open, is missing a quoted slide, or a check fails |
| REQ-CAT-ME | Media | Source media, format, edit | Edited media in the named format | The file opens as that format. | A storyboard is delivered in place of the requested media |
| REQ-CAT-AD | Admin | Source material, artifact type | Sheet, SOP, draft, or schedule | The artifact matches the quote. | Artifact missing |
| REQ-CAT-SU | Support | Threads or reply rules, quoted period | Replies and handoff log | Every quoted thread has a reply. The log names the handoff. | Replies or log missing |
| REQ-CAT-FI | Finance | Source figures, requested file | Workpaper, model, or bookkeeping file | The file contains the figures. | File missing or no figures |
| REQ-CAT-IT | IT | System, requested artifact | Config, script, or runbook | The client can apply it by following it. | Artifact cannot be applied as written |
| REQ-CAT-EN | Engineering | Question, drawings or measurements if supplied | Drawing, calculation, or specification | The file contains the requested calculation or specification. | File missing |
| REQ-CAT-LE | Legal | Document type, client facts | Draft document | The draft matches the named document. It does not claim representation. | Representation is claimed, or a check fails |

---

## 12. Phase plan

A phase starts only after the previous phase Definition of Done has passed. G0 starts from this draft. The next phase does not start because code was written.

Every phase fails if the job stalls on a missing secret, if a deliverable is a placeholder or a plan, or if a required quote, payment, or acceptance record is missing.

### G0 — PRD review

**Objective.** Agree the build contract.

**In scope.** This PRD.

**Out of scope.** Product code changes.

**Requirements.** Sections 1 through 16.

**Definition of Done.**

- [ ] A product reviewer accepts the goals, use cases, quote contract, category specifications, and proposed rules, or records replacements.
- [ ] An engineering reviewer accepts the job record, state transitions, requirements, verification methods, and phase plan, or records replacements.
- [ ] Every proposed rule in section 6.2 is locked or replaced.
- [ ] The accepted version number is recorded.
- [ ] No later phase has started.

**Evidence.** The accepted PRD version and the two review records.

### G1 — Quote

**Objective.** A client can receive and act on a complete quote.

**In scope.** Intake, classification, pricing, quote storage, quote screen.

**Out of scope.** Payment enforcement, fulfillment.

**Requirements.** REQ-IN-01 through REQ-IN-03, REQ-CL-01 through REQ-CL-03, REQ-QU-01 through REQ-QU-06, REQ-UI-01, REQ-NF-01, REQ-NF-05, REQ-NF-06.

**Engineering deliverables.** Stored rate card. Quote writer that does not call a model and does not look up Upwork. Quote screen. Tests for classification, pricing, and invalid checks.

**Definition of Done.**

- [ ] UC-01 produces a stored writing quote for $50.00.
- [ ] UC-02 asks for missing inputs and issues no quote.
- [ ] UC-03 stores a new quote, and the old quote cannot be paid.
- [ ] The same live request succeeds with the model key absent.
- [ ] The quote screen shows every section 8 field before accept.
- [ ] Automated tests for REQ-CL-01, REQ-CL-02, REQ-QU-02, and REQ-QU-06 pass.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id, stored quote, quote screen, test output.

### G2 — Payment

**Objective.** Work starts only after the exact quoted price is paid.

**In scope.** Payment amount, payment gate, return clock, job ownership.

**Out of scope.** Fulfillment quality.

**Requirements.** REQ-PAY-01 through REQ-PAY-04, REQ-NF-02, REQ-NF-03, REQ-NF-06.

**Engineering deliverables.** Payment amount read from the stored quote. Return-at written at payment. Owner check. Tests for amount mismatch and unpaid fulfillment.

**Definition of Done.**

- [ ] An accepted unpaid job produces no deliverable.
- [ ] A payment for any amount other than the quote price is rejected.
- [ ] Successful payment stores paid-at and return-at = paid-at + hours.
- [ ] A different user cannot read or pay the job.
- [ ] An accepted quote is unchanged after a rate-card revision.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id, payment record, rejected mismatch, test output.

### G3 — Acceptance record and team fulfillment

**Objective.** A paid job can be fulfilled by the team, checked, and closed or refunded under the locked rules.

**In scope.** Operator queue, acceptance record, revision, late flag, notices, job record.

**Out of scope.** Product fulfillment of a category.

**Requirements.** REQ-FU-02, REQ-FU-06, REQ-AC-01 through REQ-AC-05, REQ-TM-01 through REQ-TM-03, REQ-NT-01, REQ-RE-01, REQ-RE-02, REQ-NF-04, REQ-NF-06.

**Engineering deliverables.** Operator queue. Acceptance runner. State transitions. Notices. Job record readback. Tests for failed checks and illegal delivery.

**Definition of Done.**

- [ ] UC-05 passes on a live paid job.
- [ ] Every check is marked passed or failed.
- [ ] A failed check cannot be marked delivered.
- [ ] One included revision runs, and a second failure sets `failed`.
- [ ] A late delivery sets the late flag.
- [ ] The locked refund rule can move a job to `refunded`.
- [ ] The four client notices exist.
- [ ] The job record can be read back.
- [ ] The category remains a named gap.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id, operator screen, acceptance record, notices, test output.

### G4 — Writing fulfillment

**Objective.** The product fulfills a paid writing job.

**Requirements.** REQ-CAT-WR, REQ-FU-01, REQ-FU-03, REQ-NF-06.

**Definition of Done.**

- [ ] One live paid writing job is fulfilled by the product.
- [ ] The client can download the document in the quoted format.
- [ ] Every acceptance check passes.
- [ ] The job is `delivered`, on time or marked late.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id, downloaded file, acceptance record.

### G5 — File categories

**Objective.** The product fulfills each remaining file category.

**Requirements.** REQ-CAT-TR, REQ-CAT-MK, REQ-CAT-DA, REQ-CAT-AD, REQ-CAT-SU, REQ-CAT-FI, REQ-CAT-IT, REQ-CAT-EN, REQ-CAT-LE, REQ-FU-01, REQ-FU-03, REQ-NF-06.

**Definition of Done.**

- [ ] Translation has a passing product-fulfilled live job.
- [ ] Marketing has a passing product-fulfilled live job.
- [ ] Data has a passing product-fulfilled live job.
- [ ] Admin has a passing product-fulfilled live job.
- [ ] Support has a passing product-fulfilled live job.
- [ ] Finance has a passing product-fulfilled live job.
- [ ] IT has a passing product-fulfilled live job.
- [ ] Engineering has a passing product-fulfilled live job.
- [ ] Legal has a passing product-fulfilled live job.
- [ ] Each type was closed separately. An unpassed type remains team-fulfilled.
- [ ] Phase record lists each live job id and the tests run.

**Evidence.** Nine live job ids, nine deliverables, nine acceptance records.

### G6 — Design and media

**Objective.** The product returns real design files, decks, and media files.

**Requirements.** REQ-CAT-DE, REQ-CAT-DK, REQ-CAT-ME, REQ-FU-03, REQ-NF-06.

**Definition of Done.**

- [ ] One live paid design job returns a file that opens as the quoted format.
- [ ] UC-06 passes on one live paid deck job. The deck opens and contains the quoted slides.
- [ ] One live paid media job returns a file that opens as the quoted format.
- [ ] A text stand-in fails.
- [ ] Every acceptance check on all three jobs passes.
- [ ] Phase record lists all three live job ids and the tests run.

**Evidence.** Three live job ids and the opened files, including the deck.

### G7 — Software

**Objective.** The product returns working software.

**Requirements.** REQ-CAT-SW, REQ-FU-04, REQ-NF-06.

**Definition of Done.**

- [ ] UC-04 passes on a live paid software job.
- [ ] The client can open the URL.
- [ ] The quoted flow works.
- [ ] Saved data survives reload.
- [ ] Browser-only storage fails the job.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id, URL, reload result.

### G8 — AI

**Objective.** The product returns a system the client can run.

**Requirements.** REQ-CAT-AI, REQ-FU-01, REQ-NF-06.

**Definition of Done.**

- [ ] One live paid AI job returns the system and the run steps.
- [ ] The client can run it.
- [ ] Every acceptance check passes.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id and run result.

### G9 — Mixed requests

**Objective.** One request can return more than one deliverable.

**Requirements.** REQ-FU-05, REQ-CL-01, REQ-NF-06.

**Definition of Done.**

- [ ] One live paid request names two deliverables.
- [ ] The quote has two priced lines.
- [ ] Both deliverables are returned.
- [ ] Every check on both lines passes.
- [ ] Phase record lists the live job id and the tests run.

**Evidence.** Live job id and both artifacts.

### G10 — Final release

**Objective.** The product meets the final Definition of Done.

**Requirements.** Every requirement in this PRD.

**Definition of Done.** Section 13 is fully checked.

**Evidence.** The G10 record listing each category's passing live job id, and the release checklist.

---

## 13. Final Definition of Done

The product is releasable only when every item below is checked.

- [ ] G0 through G9 have each passed their Definition of Done.
- [ ] GOAL-01 through GOAL-06 pass.
- [ ] A client can submit every request type in section 11, in their own words, with attachments.
- [ ] Every complete request receives a stored quote with every section 8 field, priced from the stored rate card.
- [ ] Quote issuance does not require a model key and does not look up Upwork.
- [ ] The client can accept, change, or decline. A change produces a new quote.
- [ ] Work starts only after full payment of the stored quote price.
- [ ] Return-at equals paid-at plus specialist hours, shown in America/Los_Angeles.
- [ ] The product returns every named deliverable in the required format.
- [ ] A job is `delivered` only when every acceptance check passed.
- [ ] The locked revision and refund rules are implemented.
- [ ] The four client notices are implemented.
- [ ] Every job record in section 9.1 can be read back.
- [ ] Each of the 15 request types has a passing product-fulfilled live job, including the deck generator.
- [ ] A mixed request returns every named deliverable.
- [ ] No request type still requires team fulfillment.
- [ ] The release record lists the live job id for each request type.

Until every box is checked, the product is not done.

---

## 14. Current system gap

Baseline on 2026-12-31. This is not a claim of completion.

| Area | Current system | Required |
| --- | --- | --- |
| Intake | `runIntake()` calls `classifyRequest()`, which calls the model, before a quote exists. A live writing job failed with no quote when the model key was absent. | REQ-CL-03, REQ-IN-01 |
| Pricing | `parseHourlyRateCents` throws unless `SPECIALIST_HOURLY_RATE_CENTS` is set. Price is not read from the rate card in section 7. | REQ-QU-02 |
| Quote screen | Shows price, hours, return time, and checks when those fields exist. Does not show every section 8 field. | REQ-UI-01 |
| Payment | Payment can use stored `quote_json`. `REQUIRE_PAYMENT` is off in local configuration. | REQ-PAY-01 through REQ-PAY-04 |
| Fulfillment | Non-software quotes can be routed to a file step. Software still uses the app-build path. Design and media plans emit SVG. Media delivery of a storyboard does not meet REQ-CAT-ME. | Section 11 |
| Deck generator | Deck code remains in `backend/src/presentations/` and in the presentation and deck steps. The previous PRD draft listed pitch decks as out of scope. That exclusion is withdrawn. | REQ-CAT-DK, UC-06, G6 |
| Acceptance | Check text matching exists. Job states, refunds, operator queue, and the four notices are not the contract in sections 9 and 10. | G3 |
| Proof | No request type has a completed client job in this environment. Two local booking builds failed with no artifacts. | G4 through G10 |
| Phases | G0 through G10 are not done. | Section 12 and section 13 |

---

## 15. Traceability

| Goal | Requirements | Phase |
| --- | --- | --- |
| GOAL-01 | REQ-IN-01, REQ-IN-03, REQ-QU-01, REQ-CL-03 | G1 |
| GOAL-02 | REQ-QU-02, REQ-CL-02 | G1 |
| GOAL-03 | REQ-QU-03, REQ-PAY-01, REQ-PAY-02 | G1, G2 |
| GOAL-04 | REQ-AC-01, REQ-AC-02, REQ-FU-01 | G3, G4–G9 |
| GOAL-05 | REQ-PAY-03, REQ-AC-04 | G2, G3 |
| GOAL-06 | REQ-CAT-WR through REQ-CAT-LE, REQ-CAT-DK, REQ-FU-05 | G4–G10 |

---

## 16. Risks

| Risk | Handling |
| --- | --- |
| Hour estimates are wrong | Calibration after 10 completed jobs of a type. Future quotes only. |
| A rate must change | Written rate-card revision. Accepted quotes stay frozen. |
| A category cannot yet be product-fulfilled | Team fulfills the paid job. The category stays a named gap. |
| Required input is missing | Ask for that input. Do not quote. |
| Software stores data only in the browser | REQ-FU-04 fails the job. |
| Delivery is late or the revision still fails | Apply the locked remedy in section 6.2. Do not mark the job delivered. |

Calibration rule, unchanged: after 10 completed jobs of one type, revise base hours if median actual/quoted hours is outside 0.80 to 1.25, and stop assuming capacity if return time was missed on more than 2 of those 10 jobs.
