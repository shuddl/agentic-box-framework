# AgentBox Product Requirements Document

**Version:** 3.0  
**Date:** 2026-12-31  
**Status:** Draft for agreement. This document governs AgentBox. The March 2026 app-builder PRD is archived at `docs/archive/PRD-app-builder-2026-03.md` and does not govern new work.  
**Supersedes:** token-priced app builds, the `$23/month` hosting offer, and any roadmap that treats quoting as the finished product.

This PRD states what the finished product must do, how price is computed, and the gate each build phase must pass. A requirement is unmet until a live job proves it. Code in the repository is not proof.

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
- A request that requires a licensed professional to act as the client's lawyer, and the product has not been authorized to do that. Legal work in this PRD is a draft document only.
- Physical-world work that cannot be delivered as a file, a URL, or a service log.

### 2.4 What "done" means for the product

The product is done when a client can submit any request type in section 8, receive the quote, pay, and receive the checked deliverable by the quoted time, without the team doing the work.

Until a request type passes its gate, the team fulfills paid quotes of that type. The client still receives the same quote, payment, return time, and acceptance checks. Each team-fulfilled job stays a named gap.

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

---

## 4. Pricing

Price is never taken from model tokens, hosting fees, or a client-typed amount.

### 4.1 Method

Every quote is priced in this order:

1. Classify the request to one request type in section 8. If the request matches a specialty row in section 4.3, use that specialty.
2. Set the hourly rate from the rate table. The rate is the median hourly rate Upwork clients posted for that category or specialty.
3. Estimate specialist hours with the hour rules in section 4.4. Hours are the time a capable specialist needs with AI assistance. They are not model runtime.
4. Price = specialist hours × hourly rate.
5. Round the price to the nearest dollar.
6. The minimum price is one specialist hour at that quote's hourly rate.
7. Show the client the request type, the specialist hours, the hourly rate, and the price.

The team's capability changes the hours. It does not add a markup on top of the market rate. The client pays the rate buyers already post for that kind of work, for the hours this team needs.

A single team-wide rate is rejected. Posted Upwork rates in the October–November 2026 sample run from $10 an hour for admin and customer service to $55 an hour for legal. One blended rate would overcharge admin work and undercharge legal work.

### 4.2 Why this benchmark

Two public numbers describe Upwork, and they are not the same number:

- **What clients post.** Upsight measured 36,076 hourly Upwork jobs posted from 2026-10-11 to 2026-11-09 that showed an hourly range. The rate is the midpoint of that range. The marketplace median was $20. Category medians are in section 4.3. Source: [Upwork hourly rates by category, 2026](https://www.upsight.fyi/blog/upwork-hourly-rates-by-category-2026).
- **What freelancers advertise.** Upwork's own guide describes profile rates, which run higher than posted job budgets. Those profile rates are what sellers ask. They are not the price the client has already shown they will pay.

AgentBox prices from the client-posted median. That is the benchmark a buyer can compare with the job they would otherwise post.

Expert-level jobs in the same sample posted a median of $30, against $20 for all jobs. AgentBox does not apply that expert premium at launch. The launch price stays on the category median. After 10 paid jobs, quoted price is compared with the price those jobs would have carried on Upwork. A rate change after that comparison is a revision of this PRD, and it does not rewrite an accepted quote.

### 4.3 Rate table

Rates are US dollars per specialist hour. Cents are the stored unit.

| Request type | Benchmark row | Median posted rate | Cents |
| --- | --- | --- | --- |
| Writing | Writing | $25.00 | 2500 |
| Translation | Translation | $17.50 | 1750 |
| Sales and marketing | Sales & Marketing | $15.50 | 1550 |
| Data science and analytics | Data Science & Analytics | $29.50 | 2950 |
| Web, mobile, and software | Web, Mobile & Software Dev | $25.00 | 2500 |
| AI and machine learning | AI & Machine Learning | $29.50 | 2950 |
| Design and creative | Design & Creative | $22.50 | 2250 |
| Video, photo, and 3D | Design & Creative, unless a specialty row matches | $22.50 | 2250 |
| Admin support | Admin Support | $10.00 | 1000 |
| Customer service | Customer Service | $10.00 | 1000 |
| Accounting and consulting | Accounting & Consulting | $17.50 | 1750 |
| IT and networking | IT & Networking | $35.00 | 3500 |
| Engineering and architecture | Engineering & Architecture | $22.50 | 2250 |
| Legal | Legal | $55.00 | 5500 |

Specialty rows override the request-type rate when the request matches:

| Specialty | Median posted rate | Cents |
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

Photo editing has no specialty row with at least 200 rated jobs in that sample. A photo request uses the Design & Creative rate of $22.50.

A request that spans more than one type is split into deliverables. Each deliverable is priced at its own rate and hours. The quote total is the sum. The quote lists each line.

The rate table is versioned. Refreshing the table requires a new 30-day sample with the same method: hourly jobs that posted a range, rate equal to the midpoint, median by category. A refresh changes new quotes only.

### 4.4 Hour rules

Specialist hours are estimated from the request, then shown on the quote. The estimate uses these base hours for one standard deliverable: source material provided, one delivery, acceptance checks limited to that deliverable.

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
| Customer service | 3 | One reply set and handoff log, up to 20 threads |
| Accounting and consulting | 4 | One workpaper or model |
| IT and networking | 4 | One config, script, or runbook |
| Engineering and architecture | 6 | One specification, calculation, or drawing note |
| Legal | 3 | One draft document |

Add hours when the request exceeds the standard deliverable:

| Condition | Hours added |
| --- | --- |
| Each additional 1,500 words, or fraction, for writing or translation | +1 |
| Each additional target language | + base translation hours |
| Each additional campaign asset | +4 |
| Each additional 5,000 data rows, or fraction | +2 |
| Each additional software screen above 5 | +1 |
| Saved data required, and the base software quote did not already include it | already included in the software base |
| Each additional design asset | +4 |
| Each additional 60 seconds of video, or fraction | +3 |
| Each additional 20 photos, or fraction | +2 |
| Each additional support thread above 20 | +0.1, then round the quote hours up to the next 0.5 |
| Source material missing, and the client cannot supply it | do not quote; ask for the material |
| Rush: client requires return sooner than the hour estimate | do not silently compress; issue a quote whose hours and return time are honest, or decline the rush |

Hours are stored to one decimal place. A quote is never issued at zero hours.

Worked example. "Write a one-page bakery menu that lists prices" is writing, standard length. Hours = 2. Rate = $25.00. Price = $50.00. If paid at 2026-12-31 09:00 PT, return time is 2026-12-31 11:00 PT.

Worked example. "Build a booking website" is software, standard flow. Hours = 8. Rate = $25.00, or $27.50 if classified as web development. Price = $200.00 at the group rate.

### 4.5 Return time

The binding return time is the time payment succeeds, plus the quoted specialist hours.

The quote shows:

- Specialist hours
- The return time that applies if payment succeeds at the moment the quote is shown
- The sentence that the clock starts when payment succeeds

While capacity is assumed available, a quote of 24 specialist hours or fewer is returnable within 24 hours of payment. A quote above 24 specialist hours returns at payment time plus those hours. The product does not promise 24 hours for a quote whose hours exceed 24.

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
8. AgentBox produces the deliverable and checks every acceptance check.
9. A failed check is revised and checked again. The job is not marked done while any check fails.
10. The client receives the deliverable, the return time, and each check marked passed or failed.

---

## 6. Quote

Every request receives one quote before work starts. The quote contains all of the following:

| Field | Requirement |
| --- | --- |
| Restated request | The client's request in plain language |
| Request type | One type from section 8, or a line per type when the request is mixed |
| Deliverable | The exact file, URL, or service result |
| Included | What the price covers |
| Excluded | What the price does not cover |
| Acceptance checks | Observable checks the client can verify without reading code |
| Assumptions | Gaps that were filled, so the client can correct them |
| Specialist hours | From section 4.4 |
| Hourly rate | From section 4.3 |
| Price | Hours times rate, rounded to the nearest dollar, at least one hour |
| Return time | Section 4.5, in America/Los_Angeles |
| Payment due | Full price, up front |
| Rate table version | The version used to price the quote |

The client can accept the quote, request changes, or decline. Declining ends the job with no charge.

---

## 7. Functional requirements

Each requirement has an acceptance check. Priority P0 is required before the product can take a paid job. P1 is required before that request type can leave team fulfillment.

### 7.1 Request intake

**REQ-IN-01.** The product shall accept a request written in the client's own words.  
Accept: a request with no category selected produces a quote or a clarifying question.

**REQ-IN-02.** The product shall accept files, links, and examples with the request.  
Accept: an attached source file is stored with the job and named on the quote as source material.

**REQ-IN-03.** The product shall ask a clarifying question only when the deliverable, an exclusion, or an acceptance check cannot be locked.  
Accept: a complete request receives a quote with no clarifying question.

**REQ-IN-04.** Quoting shall succeed when no model key is configured.  
Accept: a live request with the model key absent still returns a complete quote.

### 7.2 Quote

**REQ-QU-01.** Every request shall receive a quote containing every field in section 6.  
Accept: a saved quote record contains every field, and the client screen shows every field.

**REQ-QU-02.** Price shall be computed only by section 4.  
Accept: a writing quote of 2 hours is priced at 2 × the writing rate, and the token-price path is not used.

**REQ-QU-03.** The client shall be able to accept, revise, or decline.  
Accept: each action is available on the quote screen and changes job state.

**REQ-QU-04.** A revision shall produce a new quote. The previous quote shall not remain acceptable.  
Accept: after a revision, payment against the previous quote price is rejected.

**REQ-QU-05.** The quote shall be stored before it is shown.  
Accept: reloading the job shows the same quote id, price, and return rule.

### 7.3 Payment

**REQ-PAY-01.** Work shall not start until the full quoted price is paid.  
Accept: an accepted unpaid quote stays unpaid and produces no deliverable.

**REQ-PAY-02.** The payment amount shall equal the stored quote price.  
Accept: a payment request for any other amount is rejected.

**REQ-PAY-03.** The return clock shall start at successful payment.  
Accept: the job record stores paid-at, and return-at equals paid-at plus specialist hours.

**REQ-PAY-04.** Production payment enforcement shall be on before a real client is charged.  
Accept: with payment enforcement on, fulfillment does not start without a successful payment.

### 7.4 Fulfillment

**REQ-FU-01.** After payment, the product shall produce the deliverable named on the quote.  
Accept: the delivered artifact matches the deliverable field.

**REQ-FU-02.** While a request type has not passed its gate, the team shall fulfill that paid quote, and the job shall be marked team-fulfilled.  
Accept: the job record names the fulfiller as team or product.

**REQ-FU-03.** A product fulfillment path shall return the file type required by section 8. A text stand-in fails when the required deliverable is a design file, a media file, or a working URL.  
Accept: a design job's delivered file opens as the named design format.

**REQ-FU-04.** Software delivery shall be a URL the client can open. If the quote says data is saved, the data shall survive reload.  
Accept: reload shows the saved record. Browser-only storage fails.

**REQ-FU-05.** A mixed request shall return every deliverable named on the quote.  
Accept: the delivery contains each named artifact.

### 7.5 Acceptance and delivery

**REQ-AC-01.** Every acceptance check on the quote shall be marked passed or failed on delivery.  
Accept: the delivery record lists each check and its result.

**REQ-AC-02.** The job shall not be marked done while any acceptance check fails.  
Accept: a forced failed check leaves the job in revision, not completed.

**REQ-AC-03.** A failed check shall be revised and checked again, unless the client changes scope.  
Accept: the job history shows the failed check, the revision, and the later result.

**REQ-AC-04.** The client shall receive the deliverable by the binding return time, or the job shall be marked late.  
Accept: delivered-at later than return-at sets the late flag.

### 7.6 Records

**REQ-RE-01.** Each job shall store the quote, payment, fulfiller, deliverable, acceptance results, paid-at, return-at, and delivered-at.  
Accept: those fields can be read back for a completed job.

**REQ-RE-02.** Each completed job shall store quoted hours and actual hours for calibration.  
Accept: the calibration record exists after completion.

---

## 8. Deliverable requirements by request type

| ID | Request type | The client receives | Fails when |
| --- | --- | --- | --- |
| REQ-CAT-WR | Writing | The finished document in the requested format | The file is missing, empty, or not the requested document |
| REQ-CAT-TR | Translation | The translated file in the requested language and format | The language or format does not match the quote |
| REQ-CAT-MK | Sales and marketing | The campaign copy, SEO brief, ad set, email sequence, or landing page named on the quote | A named asset is missing |
| REQ-CAT-DA | Data science and analytics | The cleaned dataset, analysis, and chart or dashboard named on the quote | The dataset or the analysis is missing |
| REQ-CAT-SW | Web, mobile, and software | The working app or code change at a URL the client can open | The URL does not open, or saved data does not survive reload when the quote requires it |
| REQ-CAT-AI | AI and machine learning | The working model, prompt system, or automation the client can run | The client cannot run the delivered system |
| REQ-CAT-DE | Design and creative | The logo, graphic, UI, or presentation file | The delivery is text describing the design |
| REQ-CAT-ME | Video, photo, and 3D | The edited media file in the requested format | The delivery is a storyboard in place of the requested media, unless the quote named a storyboard |
| REQ-CAT-AD | Admin support | The completed sheet, SOP, draft, or schedule | The artifact is missing |
| REQ-CAT-SU | Customer service | The support replies and the handoff log | Replies or the log are missing |
| REQ-CAT-FI | Accounting and consulting | The workpaper, model, or bookkeeping file | The file is missing or has no figures |
| REQ-CAT-IT | IT and networking | The config, script, or runbook the client can apply | The client cannot apply the delivered artifact |
| REQ-CAT-EN | Engineering and architecture | The drawing, calculation, or specification file | The file is missing |
| REQ-CAT-LE | Legal | The draft document named on the quote | The delivery claims to be legal representation |

---

## 9. Non-functional requirements

**REQ-NF-01.** A quote shall be shown without waiting on fulfillment.  
Accept: quote time is recorded separately from fulfillment time.

**REQ-NF-02.** Quote, payment, and delivery actions shall require the job owner.  
Accept: a different user cannot read or pay another client's job.

**REQ-NF-03.** An accepted quote's price, hours, rate, checks, and deliverable shall not change.  
Accept: a later rate-table refresh leaves the accepted quote unchanged.

**REQ-NF-04.** Failure to fulfill shall leave the job failed or in revision, with the reason stored. A failed job shall not be shown as completed.  
Accept: a fulfillment error sets a non-completed status.

**REQ-NF-05.** The client screen shall show price, hours, rate, return time, deliverable, and acceptance checks before the accept action.  
Accept: those fields are visible on the quote review screen.

---

## 10. Phase gates

A phase starts only after its gate requirements are agreed. A phase closes only when the gate passes on a live job. The next phase does not start because code was written.

| Gate | Phase | Entry | Pass |
| --- | --- | --- | --- |
| G0 | This PRD | Draft PRD exists | The PRD, including section 4 pricing and this gate table, is accepted or revised and then accepted |
| G1 | Quote | G0 passed | A live request returns every section 6 field. REQ-IN-04, REQ-QU-01 through REQ-QU-05, and REQ-NF-05 pass. Price matches section 4. |
| G2 | Payment | G1 passed | REQ-PAY-01 through REQ-PAY-04 pass on a live job |
| G3 | Acceptance record | G2 passed | REQ-AC-01 through REQ-AC-04 and REQ-RE-01 pass on a live job |
| G4 | Writing | G3 passed | REQ-CAT-WR passes on one live paid writing job fulfilled by the product |
| G5 | File categories | G4 passed | Each of translation, marketing, data, admin, support, finance, IT, engineering, and legal passes its section 8 requirement on a live paid job, one category at a time |
| G6 | Design and media | G4 passed | REQ-CAT-DE and REQ-CAT-ME pass on live paid jobs |
| G7 | Software | G4 passed | REQ-CAT-SW and REQ-FU-04 pass on a live paid software job |
| G8 | AI | G4 passed | REQ-CAT-AI passes on a live paid job |
| G9 | Mixed requests | G5 through G8 passed | REQ-FU-05 passes on a live paid mixed request |
| G10 | Product done | G9 passed | Every section 8 type passes. No listed type still requires team fulfillment. |

Rules that apply to every gate:

- The gate fails if the job stalls on a missing secret.
- The gate fails if the deliverable is a placeholder, a plan, or a restatement of the request.
- The gate fails if the quote, the payment record, or the acceptance record is missing.
- Every path touched in the phase has tests. The live job is still required.
- Team fulfillment can carry paid jobs during G4 through G9. Team fulfillment does not pass a category gate.

---

## 11. Current state

This section is the baseline on 2026-12-31. It is not a claim of completion.

- The repository can store a quote with hours, price, return time, and acceptance checks, and it can route a non-software quote to a file fulfillment step.
- Price still depends on a configured hourly rate, and intake still calls the model before a quote exists. A live writing request failed with no quote when the model key was absent.
- Price is not yet computed from the category rate table in section 4.
- Payment enforcement is off in local configuration.
- No request type in section 8 has a proven completed client job in this environment. Two local salon booking builds failed with no artifacts.
- The March 2026 PRD describes an app builder priced from tokens plus hosting. That product is not the destination in this document.

---

## 12. Out of scope

- Upwork bidding, proposals, or freelancer profiles.
- A monthly hosting subscription as the product price.
- Pitch decks, growth experiments, and the factory standing wall.
- Licensed legal representation.
- Changing an accepted quote's price after payment, except through a new quote for changed scope.

---

## 13. Risks

| Risk | Handling |
| --- | --- |
| Hour estimates are wrong | Calibration in section 4.7. Quotes stay assumed correct until that rule fires. |
| Category rates move | Versioned rate table. Accepted quotes stay frozen. |
| A category cannot yet be fulfilled by the product | Team fulfills the paid quote. The category stays a named gap. |
| A request cannot be quoted from the text alone | Ask only the locking questions in REQ-IN-03. |
| Software delivery stores data only in the browser | REQ-FU-04 fails the job. |

---

## 14. Requirement index

P0: REQ-IN-01, REQ-IN-02, REQ-IN-03, REQ-IN-04, REQ-QU-01, REQ-QU-02, REQ-QU-03, REQ-QU-04, REQ-QU-05, REQ-PAY-01, REQ-PAY-02, REQ-PAY-03, REQ-PAY-04, REQ-AC-01, REQ-AC-02, REQ-AC-03, REQ-AC-04, REQ-RE-01, REQ-RE-02, REQ-NF-01, REQ-NF-02, REQ-NF-03, REQ-NF-04, REQ-NF-05.

P1, by category gate: REQ-FU-01, REQ-FU-02, REQ-FU-03, REQ-FU-04, REQ-FU-05, and REQ-CAT-WR through REQ-CAT-LE.
