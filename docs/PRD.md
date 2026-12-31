# AgentBox Product Requirements Document

**Version:** 4.0  
**Date:** 2026-12-31  
**Status:** Draft for agreement. This document governs AgentBox. The March 2026 app-builder PRD is archived at `docs/archive/PRD-app-builder-2026-03.md` and does not govern new work.  
**Supersedes:** token-priced app builds, the `$23/month` hosting offer, and any roadmap that treats quoting as the finished product.

This PRD states the finished product, the Definition of Done for the product, and the requirements and Definition of Done for every phase from the first gate through the last gate. A requirement is unmet until its acceptance check passes on a live job. Code in the repository is not proof.

---

## 1. Problem

A client who can post a job on Upwork today faces four failures:

1. Scope is negotiated after bids arrive. The client does not know the exact deliverable before paying.
2. Price is a bid, not hours times a stated rate.
3. Return time is a hope.
4. Acceptance is argued after delivery.

AgentBox replaces that sequence. The client describes the request. AgentBox returns one quote with the deliverable, the exclusions, the acceptance checks, the specialist hours, the price, and the return time. Work starts only after the client accepts that quote and pays the full price. The client receives the checked deliverable by the quoted time.

---

## 2. Product

AgentBox takes any request that can be posted on Upwork today and returns the finished work.

The client leaves with the thing they asked for: a file, a working URL, a completed admin artifact, or a service log. A plan, a proposal to hire someone else, or a restatement of the request is not a delivery.

### 2.1 North star

The client submits a request, agrees to one quote, pays once, and receives work that passes every acceptance check on that quote, by the quoted return time.

### 2.2 Who it is for

The client is a person or business that would otherwise post the job on Upwork. They can describe the request in their own words. They are not required to pick a category, write a technical brief, or manage a freelancer.

### 2.3 Who it is not for

- A buyer who wants an open auction of freelancer bids.
- A request that requires a licensed professional to act as the client's lawyer. Legal work in this PRD is a draft document only.
- Physical-world work that cannot be delivered as a file, a URL, or a service log.

### 2.4 Build path

The product is built in phases G0 through G10. Each phase has requirements and a Definition of Done. A phase is done only when its Definition of Done passes. The last phase, G10, is done only when the product Definition of Done in section 15 passes.

Until a request type passes its category gate, the team fulfills paid quotes of that type. The client still receives the same quote, payment, return time, and acceptance checks. Each team-fulfilled job stays a named gap.

---

## 3. Decisions already locked

These decisions were recorded on 2026-12-31 and are requirements unless this PRD is revised:

| Decision | Rule |
| --- | --- |
| Quote accuracy | The agent quote is treated as correct until a later calibration changes the hour rules. |
| Capacity | Capacity is treated as available until a later adjustment changes return times. |
| Payment | The client pays the full quoted price up front. Half up front is unused. |
| Scope of quoting | Every request that can be posted on Upwork today gets a quote. |
| Short-term fulfillment | The team fulfills a paid quote when the product cannot yet produce that deliverable. |
| Long-term fulfillment | The product fulfills the same range of requests. |
| Time zone | Return times are stated in America/Los_Angeles. |
| Separator versus Upwork | Exact expectations are agreed before work starts. |
| Included revision | One revision inside the quoted scope is included. A scope change is a new quote. |
| Late remedy | If the deliverable is not delivered within 24 hours after the return time, the client may take a full refund. |
| Failed-delivery remedy | If the included revision still fails an acceptance check, the client may take a full refund. |

---

## 4. Pricing

Price is never taken from model tokens, hosting fees, or a client-typed amount.

### 4.1 Method

Every quote is priced in this order:

1. Classify the request to one request type in section 11. If the request matches a specialty row in section 4.3, use that specialty.
2. Read the hourly rate from the AgentBox rate card in section 4.3. The rate card is stored in the product. Quote time reads that stored card.
3. Estimate specialist hours with the hour rules in section 4.4. Hours are the time a capable specialist needs with AI assistance. They are not model runtime.
4. Price = specialist hours × hourly rate.
5. Round the price to the nearest dollar.
6. The minimum price is one specialist hour at that quote's hourly rate.
7. Show the client the request type, the specialist hours, the hourly rate, and the price.

The client, the operator, and the quote job do not look up a price on Upwork. The rate used on a quote is the number already written on the AgentBox rate card.

The team's capability changes the hours. It does not add a markup on top of the rate card.

A single team-wide rate is not used. The rate card sets a different hourly rate for each request type, from $10.00 for admin and customer service to $55.00 for legal.

### 4.2 Where the rate card comes from

The launch rate card is written in this PRD. Those numbers are the rates AgentBox charges. After launch, a quote uses the stored card only.

The launch numbers were set once from published category rates: Upsight measured 36,076 hourly Upwork jobs posted from 2026-10-11 to 2026-11-09 and published the median midpoint by category. Source: [Upwork hourly rates by category, 2026](https://www.upsight.fyi/blog/upwork-hourly-rates-by-category-2026). That publication is the origin of the launch numbers. It is not a step in quoting.

A later rate-card change is a written revision of section 4.3. The revision changes new quotes only. An accepted quote keeps the rate stored on that quote.

### 4.3 Rate card

Rates are US dollars per specialist hour. Cents are the stored unit. This table is the rate card. Launch version: `rate-card-2026-12-31`.

| Request type | Hourly rate | Cents |
| --- | --- | --- |
| Writing | $25.00 | 2500 |
| Translation | $17.50 | 1750 |
| Sales and marketing | $15.50 | 1550 |
| Data science and analytics | $29.50 | 2950 |
| Web, mobile, and software | $25.00 | 2500 |
| AI and machine learning | $29.50 | 2950 |
| Design and creative | $22.50 | 2250 |
| Video, photo, and 3D | $22.50 | 2250 |
| Admin support | $10.00 | 1000 |
| Customer service | $10.00 | 1000 |
| Accounting and consulting | $17.50 | 1750 |
| IT and networking | $35.00 | 3500 |
| Engineering and architecture | $22.50 | 2250 |
| Legal | $55.00 | 5500 |

Specialty rows override the request-type rate when the request matches:

| Specialty | Hourly rate | Cents |
| --- | --- | --- |
| Content writing | $25.00 | 2500 |
| Translation and localization | $18.50 | 1850 |
| Digital marketing | $16.50 | 1650 |
| Data analysis | $32.50 | 3250 |
| Web development | $27.50 | 2750 |
| Mobile development | $22.50 | 2250 |
| AI apps and integration | $32.50 | 3250 |
| Graphic, editorial, and presentation design | $25.00 | 2500 |
| Branding and logo design | $25.00 | 2500 |
| Product design | $30.00 | 3000 |
| Video and animation | $18.50 | 1850 |
| 3D modeling and CAD | $22.50 | 2250 |
| Virtual assistance | $8.50 | 850 |
| Data entry | $8.00 | 800 |
| Accounting and bookkeeping | $15.00 | 1500 |
| Financial planning | $45.00 | 4500 |
| DevOps and solution architecture | $42.50 | 4250 |
| Corporate and contract law | $60.00 | 6000 |

A photo request uses the design rate of $22.50.

A request that spans more than one type is split into deliverables. Each deliverable is priced at its own rate and hours. The quote total is the sum. The quote lists each line.

### 4.4 Hour rules

The estimate uses these base hours for one standard deliverable: source material provided, one delivery, one included revision, acceptance checks limited to that deliverable.

| Request type | Base hours | A standard deliverable is |
| --- | --- | --- |
| Writing | 2 | One document up to 1,500 words |
| Translation | 2 | One document up to 1,500 words, one target language |
| Sales and marketing | 4 | One campaign asset: copy set, SEO brief, ad set, or email sequence |
| Data science and analytics | 4 | One cleaned table and one analysis of up to 5,000 rows |
| Web, mobile, and software | 8 | One working flow at a URL, up to 5 screens, data saved if the request requires saved data |
| AI and machine learning | 6 | One prompt system or automation the client can run |
| Design and creative | 4 | One logo, graphic, UI screen, or presentation up to 10 slides |
| Video, photo, and 3D | 6 | One edited asset up to 60 seconds, 20 photos, or one 3D still |
| Admin support | 2 | One sheet, SOP, draft, or schedule |
| Customer service | 3 | One reply set and handoff log, up to 20 threads, covering one quoted period |
| Accounting and consulting | 4 | One workpaper or model |
| IT and networking | 4 | One config, script, or runbook |
| Engineering and architecture | 6 | One specification, calculation, or drawing note |
| Legal | 3 | One draft document |

| Condition | Hours added |
| --- | --- |
| Each additional 1,500 words, or fraction, for writing or translation | +1 |
| Each additional target language | + base translation hours |
| Each additional campaign asset | +4 |
| Each additional 5,000 data rows, or fraction | +2 |
| Each additional software screen above 5 | +1 |
| Each additional design asset | +4 |
| Each additional 60 seconds of video, or fraction | +3 |
| Each additional 20 photos, or fraction | +2 |
| Each additional support thread above 20 | +0.1, then round the quote hours up to the next 0.5 |
| Source material missing, and the client cannot supply it | Do not quote. Ask for the material. |
| Client requires return sooner than the hour estimate | Do not compress the hours. Quote the honest hours and return time. |

Hours are stored to one decimal place. A quote is never issued at zero hours.

Worked example. "Write a one-page bakery menu that lists prices" is writing, standard length. Hours = 2. Rate = $25.00. Price = $50.00. If paid at 2026-12-31 09:00 PT, return time is 2026-12-31 11:00 PT.

Worked example. "Build a booking website" is software, standard flow. Hours = 8. Rate = $25.00, or $27.50 if classified as web development. Price = $200.00 at the request-type rate.

### 4.5 Return time

The binding return time is the time payment succeeds, plus the quoted specialist hours.

The quote shows the specialist hours, the return time that applies if payment succeeds when the quote is shown, and the sentence that the clock starts when payment succeeds.

While capacity is assumed available, a quote of 24 specialist hours or fewer is returnable within 24 hours of payment. A quote above 24 specialist hours returns at payment time plus those hours.

All displayed times use America/Los_Angeles.

### 4.6 What the client pays

- The charged amount equals the price on the accepted quote.
- Payment is the full price, before work starts.
- A client-supplied amount that differs from the quote is rejected.
- Work does not start on an unpaid quote.
- A scope change after acceptance voids the unpaid quote and produces a new quote. If the old quote was already paid, the price difference is quoted before the new scope starts.

### 4.7 Calibration

After each completed job, store quoted hours, actual specialist hours, quoted price, and whether the return time held.

After 10 completed jobs of one request type:

- If median actual hours divided by quoted hours is outside 0.80 to 1.25, revise that type's base hours.
- If return time was missed on more than 2 of those 10 jobs, capacity for that type is no longer assumed, and new quotes use the observed return time.

Calibration changes future quotes only.

---

## 5. Client journey

1. The client describes the request in their own words and may attach files, links, and examples.
2. If the deliverable, exclusions, or acceptance checks cannot be locked, AgentBox asks only the questions required to lock them.
3. AgentBox shows one quote with every field in section 6.
4. The client accepts, requests a change, or declines.
5. A change produces a new quote. The previous quote cannot be accepted.
6. The client pays the full price.
7. Fulfillment starts. The return clock starts.
8. The deliverable is produced and checked against every acceptance check.
9. A failed check is revised once inside the quoted scope and checked again. The job is not marked done while any check fails.
10. The client receives the deliverable, the return time, and each check marked passed or failed.

---

## 6. Quote

Every request receives one quote before work starts. The quote contains all of the following:

| Field | Requirement |
| --- | --- |
| Restated request | The client's request in plain language |
| Request type | One type from section 11, or a line per type when the request is mixed |
| Deliverable | The exact file, URL, or service result, including format |
| Included | What the price covers, including one revision inside this scope |
| Excluded | What the price does not cover |
| Acceptance checks | 2 to 5 observable checks the client can verify without reading code |
| Assumptions | Gaps that were filled, so the client can correct them |
| Specialist hours | From section 4.4 |
| Hourly rate | From the stored rate card in section 4.3 |
| Rate card version | The version used to price the quote |
| Price | Hours times rate, rounded to the nearest dollar, at least one hour |
| Return time | Section 4.5, in America/Los_Angeles |
| Payment due | Full price, up front |
| Included revision | One revision inside the quoted scope |

The client can accept the quote, request changes, or decline. Declining ends the job with no charge.

An acceptance check is valid only when a person can mark it passed or failed by opening the deliverable. "The work is high quality" is not a valid check. "The menu lists a price for every item" is a valid check.

---

## 7. Job states

Every job is in exactly one of these states:

| State | Meaning |
| --- | --- |
| `quoted` | A current quote is stored and shown. Work has not started. |
| `declined` | The client declined. No charge. |
| `accepted` | The client accepted the current quote. Payment has not succeeded. |
| `paid` | Full payment succeeded. The return clock is running. |
| `in_progress` | Fulfillment has started. |
| `in_revision` | An acceptance check failed, and the included revision is underway. |
| `delivered` | Every acceptance check passed, and the client can open the deliverable. |
| `late` | Delivered-at is later than return-at. The deliverable may still be delivered. |
| `failed` | Fulfillment stopped, or the included revision still failed a check. |
| `refunded` | A full refund was issued under section 3. |

A job moves forward only through these states. A failed job is never shown as delivered.

---

## 8. Classification

**REQ-CL-01.** The product shall assign every request one request type from section 11, or one line per type when the request names more than one deliverable.  
Accept: "Write a bakery menu" is writing. "Translate this contract into Spanish" is translation. "Build a booking website" is software. "Write the menu and design the logo" produces two quote lines.

**REQ-CL-02.** When the request matches a specialty row in section 4.3, the product shall use that specialty rate.  
Accept: "Build a website" uses the web development rate of $27.50. A writing request with no specialty match uses the writing rate of $25.00.

**REQ-CL-03.** Classification and quoting shall succeed when no model key is configured.  
Accept: a live request with the model key absent still returns a request type, a rate, and a complete quote.

---

## 9. Functional requirements

Each requirement has an acceptance check. P0 is required before the product can take a paid job. P1 is required before that request type can leave team fulfillment.

### 9.1 Request intake

**REQ-IN-01.** The product shall accept a request written in the client's own words.  
Accept: a request with no category selected produces a quote or a clarifying question.

**REQ-IN-02.** The product shall accept files, links, and examples with the request.  
Accept: an attached source file is stored with the job and named on the quote as source material.

**REQ-IN-03.** The product shall ask a clarifying question only when the deliverable, an exclusion, or an acceptance check cannot be locked.  
Accept: a complete request receives a quote with no clarifying question.

### 9.2 Quote

**REQ-QU-01.** Every request shall receive a quote containing every field in section 6.  
Accept: a saved quote record contains every field, and the client screen shows every field.

**REQ-QU-02.** Price shall be computed only by section 4, from the rate card stored in the product.  
Accept: a writing quote of 2 hours is priced at 2 × the stored writing rate of $25.00, the token-price path is not used, and the quote succeeds with no Upwork lookup.

**REQ-QU-03.** The client shall be able to accept, revise, or decline.  
Accept: each action is available on the quote screen and changes job state.

**REQ-QU-04.** A revision shall produce a new quote. The previous quote shall not remain acceptable.  
Accept: after a revision, payment against the previous quote price is rejected.

**REQ-QU-05.** The quote shall be stored before it is shown.  
Accept: reloading the job shows the same quote id, price, and return rule.

**REQ-QU-06.** Every acceptance check on the quote shall be valid under section 6.  
Accept: a quote with fewer than 2 checks, more than 5 checks, or a check that cannot be marked by opening the deliverable is rejected and rewritten before it is shown.

### 9.3 Payment

**REQ-PAY-01.** Work shall not start until the full quoted price is paid.  
Accept: an accepted unpaid quote stays unpaid and produces no deliverable.

**REQ-PAY-02.** The payment amount shall equal the stored quote price.  
Accept: a payment request for any other amount is rejected.

**REQ-PAY-03.** The return clock shall start at successful payment.  
Accept: the job record stores paid-at, and return-at equals paid-at plus specialist hours.

**REQ-PAY-04.** Production payment enforcement shall be on before a real client is charged.  
Accept: with payment enforcement on, fulfillment does not start without a successful payment.

### 9.4 Fulfillment

**REQ-FU-01.** After payment, the named deliverable shall be produced.  
Accept: the delivered artifact matches the deliverable field, including format.

**REQ-FU-02.** While a request type has not passed its gate, the team shall fulfill that paid quote, and the job shall be marked team-fulfilled.  
Accept: the job record names the fulfiller as team or product.

**REQ-FU-03.** A product fulfillment path shall return the file type required by section 11. A text stand-in fails when the required deliverable is a design file, a media file, or a working URL.  
Accept: a design job's delivered file opens as the named design format.

**REQ-FU-04.** Software delivery shall be a URL the client can open. If the quote says data is saved, the data shall survive reload.  
Accept: reload shows the saved record. Browser-only storage fails.

**REQ-FU-05.** A mixed request shall return every deliverable named on the quote.  
Accept: the delivery contains each named artifact.

**REQ-FU-06.** The quote shall include one revision inside the quoted scope.  
Accept: the first failed check starts `in_revision`. A second failure of the same scope sets `failed` and offers the refund in section 3.

### 9.5 Acceptance and delivery

**REQ-AC-01.** Every acceptance check on the quote shall be marked passed or failed on delivery.  
Accept: the delivery record lists each check and its result.

**REQ-AC-02.** The job shall not be marked delivered while any acceptance check fails.  
Accept: a forced failed check leaves the job in revision or failed, not delivered.

**REQ-AC-03.** A failed check shall be revised and checked again, unless the client changes scope.  
Accept: the job history shows the failed check, the revision, and the later result.

**REQ-AC-04.** The client shall receive the deliverable by the binding return time, or the job shall be marked late.  
Accept: delivered-at later than return-at sets the late flag.

**REQ-AC-05.** A late job that is still undelivered 24 hours after return-at shall offer the full refund in section 3.  
Accept: the job record shows the refund offer, and accepting it sets `refunded`.

### 9.6 Team fulfillment

**REQ-TM-01.** A paid job whose request type has not passed its category gate shall appear in the team queue with the quote, source material, return time, and acceptance checks.  
Accept: an operator can open that job and see those fields.

**REQ-TM-02.** The operator shall upload the deliverable against that job. The same acceptance checks shall run.  
Accept: a team upload with a failing check does not mark the job delivered.

**REQ-TM-03.** Team fulfillment shall not pass a category gate.  
Accept: the category remains a named gap until a product-fulfilled live job passes.

### 9.7 Notifications and records

**REQ-NT-01.** The client shall be notified when the quote is ready, when payment succeeds, when the deliverable is delivered, and when the job is late.  
Accept: each of those four events creates a client-visible notice on the job.

**REQ-RE-01.** Each job shall store the quote, payment, fulfiller, deliverable, acceptance results, paid-at, return-at, delivered-at, and state.  
Accept: those fields can be read back for a completed job.

**REQ-RE-02.** Each completed job shall store quoted hours and actual hours for calibration.  
Accept: the calibration record exists after completion.

---

## 10. Quote screen

Before the accept action, the client screen shall show:

- Restated request
- Deliverable and format
- Included and excluded
- Each acceptance check
- Assumptions
- Specialist hours
- Hourly rate
- Price
- Return time in America/Los_Angeles
- Payment due: full price, up front
- Included revision
- Accept, request a change, and decline

**REQ-UI-01.** The quote screen shall show every item in this section before accept.  
Accept: a reviewer can read each item on the screen without opening a separate record.

---

## 11. Deliverable requirements by request type

Each category requirement includes the inputs required to quote, the output, the quality bar, and the failure condition. One included revision applies to every category.

| ID | Request type | Required to quote | Client receives | Quality bar | Fails when |
| --- | --- | --- | --- | --- | --- |
| REQ-CAT-WR | Writing | Topic, audience, length or "standard", and format | The finished document in the requested format | Every acceptance check on the quote passes | The file is missing, empty, the wrong format, or a check fails |
| REQ-CAT-TR | Translation | Source text or file, target language, and format | The translated file in that language and format | Every acceptance check passes, and the language matches the quote | The language or format does not match, or a check fails |
| REQ-CAT-MK | Sales and marketing | The asset named, the offer, and the audience | Each named asset: campaign copy, SEO brief, ad set, email sequence, or landing page | Every named asset is present and every check passes | A named asset is missing, or a check fails |
| REQ-CAT-DA | Data science and analytics | The source data, and the question to answer | The cleaned dataset, the analysis, and the chart or dashboard named on the quote | Figures in the analysis match the cleaned dataset | The dataset or the analysis is missing, or a figure does not match |
| REQ-CAT-SW | Web, mobile, and software | The user flow, and whether data must be saved | The working app or code change at a URL the client can open | The quoted flow works. Saved data survives reload when the quote requires it | The URL does not open, the flow fails, or saved data is browser-only |
| REQ-CAT-AI | AI and machine learning | The task the system must perform, and how the client will run it | The model, prompt system, or automation, plus the steps to run it | The client can run the delivered system and every check passes | The client cannot run it, or a check fails |
| REQ-CAT-DE | Design and creative | The asset type, and any brand constraints supplied | The logo, graphic, UI, or presentation file in the named format | The file opens as that format and every check passes | The delivery is text describing the design, or the file does not open |
| REQ-CAT-ME | Video, photo, and 3D | The source media, the requested format, and the edit | The edited media file in the requested format | The file opens as that format and every check passes | The delivery is a storyboard in place of the requested media, unless the quote named a storyboard |
| REQ-CAT-AD | Admin support | The source material and the artifact type | The completed sheet, SOP, draft, or schedule | The artifact is complete against the quote and every check passes | The artifact is missing, or a check fails |
| REQ-CAT-SU | Customer service | The threads or the reply rules, and the quoted period | The support replies and the handoff log | Every quoted thread has a reply, and the log names what was handed off | Replies or the log are missing |
| REQ-CAT-FI | Accounting and consulting | The source figures and the workpaper or model requested | The workpaper, model, or bookkeeping file | The file contains the figures and every check passes | The file is missing, has no figures, or a check fails |
| REQ-CAT-IT | IT and networking | The system, and the config, script, or runbook requested | The config, script, or runbook the client can apply | The client can apply the artifact by following it, and every check passes | The artifact cannot be applied as written, or a check fails |
| REQ-CAT-EN | Engineering and architecture | The specification question, and any drawings or measurements supplied | The drawing, calculation, or specification file | The file contains the requested calculation or specification and every check passes | The file is missing, or a check fails |
| REQ-CAT-LE | Legal | The document type and the facts supplied by the client | The draft document named on the quote | The draft matches the named document and every check passes | The delivery claims to be legal representation, or a check fails |

If a required input is missing, the product asks for that input and does not issue the quote.

Ongoing customer service or virtual assistance covers only the period and volume named on the quote. Further work is a new quote.

---

## 12. Non-functional requirements

**REQ-NF-01.** A quote shall be shown without waiting on fulfillment.  
Accept: quote time is recorded separately from fulfillment time.

**REQ-NF-02.** Quote, payment, and delivery actions shall require the job owner.  
Accept: a different user cannot read or pay another client's job.

**REQ-NF-03.** An accepted quote's price, hours, rate, checks, and deliverable shall not change.  
Accept: a later rate-card revision leaves the accepted quote unchanged.

**REQ-NF-04.** Failure to fulfill shall leave the job failed or in revision, with the reason stored. A failed job shall not be shown as delivered.  
Accept: a fulfillment error sets `failed` or `in_revision`.

**REQ-NF-05.** The client screen shall show price, hours, rate, return time, deliverable, and acceptance checks before the accept action.  
Accept: those fields are visible on the quote review screen.

**REQ-NF-06.** Every path touched in a phase shall have tests, and the phase gate shall still require the live job.  
Accept: the phase record lists the tests run and the live job id.

---

## 13. Phase requirements and Definition of Done

A phase starts only after the previous phase Definition of Done has passed, except G0, which starts from this draft. A phase closes only when its own Definition of Done passes on the evidence named below. The next phase does not start because code was written.

Rules that apply to every phase:

- The phase fails if the job stalls on a missing secret.
- The phase fails if the deliverable is a placeholder, a plan, or a restatement of the request.
- The phase fails if a required quote, payment, or acceptance record is missing.
- Tests cover every path touched in the phase. The live job is still required.
- Team fulfillment can carry paid jobs during G4 through G9. Team fulfillment does not pass a category gate.

### G0 — PRD

**Requirements:** this PRD, including the rate card, the product Definition of Done, and the Definition of Done for G0 through G10.

**Definition of Done:** the PRD is accepted, or revised and then accepted. No product build for a later phase starts before G0 is done.

**Evidence:** the accepted PRD version.

### G1 — Quote

**Requirements:** REQ-CL-01, REQ-CL-02, REQ-CL-03, REQ-IN-01, REQ-IN-02, REQ-IN-03, REQ-QU-01 through REQ-QU-06, REQ-UI-01, REQ-NF-01, REQ-NF-05.

**Definition of Done:** a live request returns every section 6 field from the stored rate card. The client can accept, revise, or decline. A revision produces a new quote. The quote succeeds with no model key and with no Upwork lookup. Price matches section 4.

**Evidence:** the live job id, the stored quote, and the quote screen.

### G2 — Payment

**Requirements:** REQ-PAY-01 through REQ-PAY-04, REQ-NF-02, REQ-NF-03.

**Definition of Done:** work does not start until the full quoted price is paid. The charged amount equals the stored quote price. The return clock starts at successful payment. An accepted quote does not change.

**Evidence:** the live job id, paid-at, return-at, and the rejected mismatched payment.

### G3 — Acceptance record

**Requirements:** REQ-AC-01 through REQ-AC-05, REQ-FU-06, REQ-NT-01, REQ-RE-01, REQ-RE-02, REQ-NF-04, and REQ-TM-01 through REQ-TM-03.

**Definition of Done:** a paid job can be team-fulfilled. Delivery marks every acceptance check passed or failed. The job cannot be marked delivered while any check fails. The included revision runs once. A late undelivered job offers the refund. The four client notices exist. The job record can be read back.

**Evidence:** one live paid job carried through team fulfillment to delivered or refunded, with the acceptance record and notices.

### G4 — Writing

**Requirements:** REQ-CAT-WR, REQ-FU-01, REQ-FU-03.

**Definition of Done:** one live paid writing job is fulfilled by the product. The client can download the document. Every acceptance check passes. The job is delivered by the return time, or marked late under REQ-AC-04.

**Evidence:** the live job id, the downloaded file, and the acceptance record.

### G5 — File categories

**Requirements:** REQ-CAT-TR, REQ-CAT-MK, REQ-CAT-DA, REQ-CAT-AD, REQ-CAT-SU, REQ-CAT-FI, REQ-CAT-IT, REQ-CAT-EN, REQ-CAT-LE, REQ-FU-01, REQ-FU-03.

**Definition of Done:** each of those nine request types passes its section 11 requirement on a live paid job fulfilled by the product. The types are closed one at a time. A type that has not passed stays team-fulfilled.

**Evidence:** one live job id, deliverable, and acceptance record for each of the nine types.

### G6 — Design and media

**Requirements:** REQ-CAT-DE, REQ-CAT-ME, REQ-FU-03.

**Definition of Done:** one live paid design job and one live paid media job each return the requested file type. A text stand-in fails. Every acceptance check passes.

**Evidence:** the two live job ids and the opened files.

### G7 — Software

**Requirements:** REQ-CAT-SW, REQ-FU-04.

**Definition of Done:** one live paid software job returns a URL the client can open. The quoted flow works. If the quote says data is saved, the data survives reload. Browser-only storage fails the phase.

**Evidence:** the live job id, the URL, and the reload result.

### G8 — AI

**Requirements:** REQ-CAT-AI, REQ-FU-01.

**Definition of Done:** one live paid AI job returns a model, prompt system, or automation the client can run, and every acceptance check passes.

**Evidence:** the live job id and the run result.

### G9 — Mixed requests

**Requirements:** REQ-FU-05, REQ-CL-01.

**Definition of Done:** one live paid request that names more than one deliverable returns every named deliverable, and every acceptance check on every line passes.

**Evidence:** the live job id and each delivered artifact.

### G10 — Product done

**Requirements:** every requirement in this PRD, and the product Definition of Done in section 15.

**Definition of Done:** section 15 passes. No request type in section 11 still requires team fulfillment.

**Evidence:** the G10 record listing each category's passing live job id, and confirmation that the team queue has no category still marked as a product gap.

---

## 14. Current state

This section is the baseline on 2026-12-31. It is not a claim of completion.

- G0 is not done. This PRD is a draft.
- The repository can store a quote with hours, price, return time, and acceptance checks, and it can route a non-software quote to a file fulfillment step.
- Price still depends on a configured hourly rate, and intake still calls the model before a quote exists. A live writing request failed with no quote when the model key was absent.
- Price is not yet computed from the stored rate card in section 4.
- Payment enforcement is off in local configuration.
- No request type in section 11 has a proven completed client job in this environment. Two local salon booking builds failed with no artifacts.
- G1 through G10 are not done.

---

## 15. Product Definition of Done

The product is done only when all of the following are true:

1. A client can submit any request type in section 11, in their own words, with files, links, and examples.
2. The product issues one quote containing every field in section 6, priced from the stored rate card, with no Upwork lookup and with no model key required to issue the quote.
3. The client can accept, request a change, or decline. A change produces a new quote.
4. Work starts only after the full quoted price is paid. The charged amount equals the stored quote price.
5. The return clock starts when payment succeeds. Return times are stated in America/Los_Angeles.
6. The product produces every deliverable named on the quote, in the format required by section 11.
7. Every acceptance check is marked passed or failed. The job is delivered only when every check has passed.
8. One revision inside the quoted scope is included. A failed revision follows the refund rule in section 3.
9. A late undelivered job follows the late remedy in section 3.
10. The client is notified when the quote is ready, when payment succeeds, when the work is delivered, and when the job is late.
11. Each job record stores the quote, payment, fulfiller, deliverable, acceptance results, state, paid-at, return-at, and delivered-at.
12. Every request type in section 11 has passed its category gate on a live paid job fulfilled by the product.
13. A mixed request returns every named deliverable.
14. Team fulfillment is no longer required for any request type in section 11.
15. G0 through G9 have each passed their Definition of Done.

Until every item above is true, the product is not done.

---

## 16. Out of scope

- Upwork bidding, proposals, or freelancer profiles.
- A monthly hosting subscription as the product price.
- Pitch decks, growth experiments, and the factory standing wall.
- Licensed legal representation.
- Changing an accepted quote's price after payment, except through a new quote for changed scope.
- Recurring work beyond the period and volume named on the quote.

---

## 17. Risks

| Risk | Handling |
| --- | --- |
| Hour estimates are wrong | Calibration in section 4.7. Quotes stay assumed correct until that rule fires. |
| A rate needs to change | Written rate-card revision. Accepted quotes stay frozen. Quoting never waits on an outside price lookup. |
| A category cannot yet be fulfilled by the product | Team fulfills the paid quote. The category stays a named gap. |
| A request cannot be quoted from the text alone | Ask only for the missing inputs in section 11. |
| Software delivery stores data only in the browser | REQ-FU-04 fails the job. |
| Delivery is late or the revision still fails | Section 3 refund rules. The job is not marked delivered. |

---

## 18. Requirement index

P0, required by G3: REQ-CL-01, REQ-CL-02, REQ-CL-03, REQ-IN-01, REQ-IN-02, REQ-IN-03, REQ-QU-01, REQ-QU-02, REQ-QU-03, REQ-QU-04, REQ-QU-05, REQ-QU-06, REQ-UI-01, REQ-PAY-01, REQ-PAY-02, REQ-PAY-03, REQ-PAY-04, REQ-FU-02, REQ-FU-06, REQ-AC-01, REQ-AC-02, REQ-AC-03, REQ-AC-04, REQ-AC-05, REQ-TM-01, REQ-TM-02, REQ-TM-03, REQ-NT-01, REQ-RE-01, REQ-RE-02, REQ-NF-01, REQ-NF-02, REQ-NF-03, REQ-NF-04, REQ-NF-05, REQ-NF-06.

P1, required by the category gates and G10: REQ-FU-01, REQ-FU-03, REQ-FU-04, REQ-FU-05, and REQ-CAT-WR through REQ-CAT-LE.
