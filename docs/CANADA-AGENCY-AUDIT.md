# Canada Agency Audit — Famous Auto Glass AI Receptionist

Date: 2026-12-13. Prepared two ways at once: **as the client** (Toronto auto
glass owner buying a professional service) and **as a Canada agency**
delivering one. It lists what a complete professional deliverable includes,
where the current build honestly stands against it, and the priority order
to close the gaps.

Honesty rules for this document:

- No invented statistics, conversion claims, or market numbers.
- "Current state" means verified in the repo / on the live pages on this
  date — not planned, not promised.
- Legal items are an engineering/agency checklist, **not legal advice**.
  Canadian privacy/telecom review by a qualified professional is required
  before real customer calls.

---

## 1. What a professional deliverable includes (checklist)

### 1.1 Public / customer-facing

- [ ] Branded Talk-to-AI page in the client's name, phone + laptop, plain
      language, no internal/provider names visible.
- [ ] Clear explanation of how it works on the client's real number:
      team rings first, AI picks up if nobody answers, AI after hours.
- [ ] AI disclosure in the first sentence of every call and on the page.
- [ ] Never-promise discipline visible: no price, no insurance outcome,
      no booking/arrival time, no warranty terms from the AI.
- [ ] 911 instruction for injury/immediate danger, on page and on call.
- [ ] Services list matching the client's real, confirmed offering only.
- [ ] Privacy notice + terms pages on the client's website (see 1.6).
- [ ] Human escape: caller can ask for a person; honest behaviour after
      hours (priority callback, never fake availability).

### 1.2 Technician screen (daily work)

- [ ] One simple list: new / today / all requests, big tap targets,
      readable on a phone in a workshop.
- [ ] Request card in plain words: name, phone (read back on call), car,
      glass, city/intersection, home-vs-shop, insurance-vs-own-pocket,
      VIN status, urgency flag.
- [ ] One-tap call customer; type only the price to send the quotation.
- [ ] Quotation template auto-filled with customer + job details;
      technician approves before anything sends.
- [ ] Status flow that cannot lie: "sent" only after actual send,
      declined/cancelled never shown as done.
- [ ] Fix-details path when the AI misheard something.
- [ ] Personal sign-in per technician (who sent which quotation).

### 1.3 Admin / owner portal

- [ ] Overview: system status + today's numbers (calls, customers,
      quotations, jobs, prices promised by AI = 0).
- [ ] Business settings: hours (incl. Sunday + holidays), routing rule,
      ring time, alert contacts — editable by owner, applied live.
- [ ] Team & permissions: owner / manager / technician roles plus
      per-person overrides; owner controls everything.
- [ ] Reports: calls / customers / quotations / jobs by period, where
      calls went (team-first, AI in-hours, AI after-hours, urgent).
- [ ] Connections page: honest status per integration (on / ready /
      setup pending) with what each still needs and from whom.
- [ ] Knowledge & rules: services, what the AI collects, greeting,
      never-promise list — owner-visible, changes safety-checked.
- [ ] Privacy & safety: recording status, data rules, 911 rule.
- [ ] Admin protected by real login; not reachable by the public.

### 1.4 Reports & accountability

- [ ] Numbers come from real call records, never typed in or estimated.
- [ ] Audit trail: who changed a lead/quotation/job, and when.
- [ ] Monthly owner summary in plain words (volume, after-hours saves,
      urgent count, quotation turnaround) — only once real data exists.
- [ ] Export of the client's own data on request (leads, quotations).

### 1.5 Integrations

- [ ] Shop phone routing on the client's carrier: team-first ring
      (~10 s target), AI on no-answer/busy, voicemail race removed,
      after-hours AI direct. Proven with test calls, not assumed.
- [ ] Canada number on the **client's own business account**, in the
      client's name; customers keep dialling the number they know.
- [ ] WhatsApp quotations: template approved, customer permission
      recorded, technician-approved price; auto-send only after consent
      + template compliance is proven.
- [ ] Email alerts to the shop on every new request (and urgent = immediate).
- [ ] Website enquiry form feeding the same technician list.
- [ ] Optional later: calendar/job scheduling, payments (never card
      details over AI call or chat; PCI-compliant route only), CRM sync.

### 1.6 Privacy — PIPEDA / Ontario

Ontario private-sector commercial activity generally falls under PIPEDA
(Ontario has no substantially-similar general private-sector privacy law;
PHIPA covers health information). Checklist:

- [ ] Named person accountable for privacy; privacy contact published.
- [ ] Purpose stated at collection (quotation + callback); consent basis
      recorded; minimum necessary data only; VIN optional.
- [ ] Privacy policy + terms on the client website (none found at last
      audit) covering the AI receptionist, messaging, retention.
- [ ] Retention + deletion schedule defined and actually enforced;
      customer access/correction/deletion process that works.
- [ ] Safeguards: access control per role, tenant isolation, encrypted
      transport/storage, secrets in a vault, PII-safe logs.
- [ ] Subprocessor list + data-processing terms for every provider that
      touches customer data; data-residency position stated honestly
      (PIPEDA allows cross-border processing with accountability and
      transparency — the client may still require Canada hosting).
- [ ] Breach plan: report to the Privacy Commissioner of Canada and
      notify affected individuals where there is a real risk of
      significant harm; keep breach records for 24 months.
- [ ] Recording OFF by default. Canada's one-party-consent rule for
      interception does not remove PIPEDA notice/consent duties —
      recording/transcripts need written client approval, caller notice,
      retention and access rules before any switch-on.
- [ ] No voiceprint/biometric identification; no sale/sharing of data;
      no training on call data without permission and review.

### 1.7 Messaging — CASL + channel rules

- [ ] CASL: commercial electronic messages (email/SMS; WhatsApp treated
      with the same discipline) need consent (express or properly
      implied), sender identification, and a working unsubscribe where
      required. A quotation message still needs a recorded permission
      basis — capture it on the call.
- [ ] Consent records kept per customer (when, how, what wording).
- [ ] WhatsApp Business policy + template approval before customer
      messages at scale; no insurance "$0/coverage" language in templates.
- [ ] Technician alerts internal-only, minimum personal data.
- [ ] Inbound-only AI posture; any outbound calling reviewed against
      CRTC telemarketing / do-not-call rules and caller-ID accuracy.

### 1.8 Accessibility — AODA / WCAG

- [ ] AODA applies to Ontario organizations with 1+ employees (customer
      service standard included). The IASR website requirement
      (WCAG 2.0 AA) applies to private/non-profit organizations with
      50+ employees — confirm the client's headcount for the legal duty,
      but build to WCAG 2.2 AA as the quality bar regardless.
- [ ] Pages: keyboard operable, visible focus, labelled controls,
      contrast, touch targets, reduced-motion support, works on old phones.
- [ ] Voice: one question at a time, patient pacing, read-backs,
      choice questions, human escape; a non-voice path (form/text)
      for callers who cannot use voice.
- [ ] Accessibility feedback process published by the business.

### 1.9 Language — bilingual reality check

- [ ] No general legal duty for a private Ontario auto-glass business to
      serve customers in French: the federal Official Languages Act binds
      federal institutions, and Ontario's French Language Services Act
      binds government services in designated areas. Quebec's French
      requirements would matter only if marketing/serving in Quebec.
- [ ] Business case is separate from law: Toronto/GTA customers may
      expect French and other languages. English first; French and
      Punjabi/Hindi/Spanish only after native-speaker + voice-quality
      testing. Never fake fluency; record language preference and offer
      a human callback for unsupported languages.

### 1.10 Consumer-protection & trade discipline

- [ ] Ontario Consumer Protection Act + federal Competition Act: no
      false/misleading claims anywhere (site, AI script, quotations) —
      price, warranty, "free", same-day, ratings, years in business.
- [ ] Insurance: only the insurer decides coverage. AI and templates
      never promise coverage, $0, deductible or premium outcomes;
      insurance advice belongs to licensed parties.
- [ ] Warranty wording only as approved in writing by the client.
- [ ] ADAS calibration described per vehicle-maker procedure, confirmed
      by the technician, documented on the job.
- [ ] AI disclosure kept even though no enacted federal AI-specific
      statute is in force at this writing (verify current status at
      go-live): disclosure is the consumer-protection expectation.

### 1.11 Security & reliability

- [ ] Real login + sessions + rate limiting on technician/admin; role
      checks enforced on the server, not just hidden buttons.
- [ ] Webhook signature verification; least-privilege keys; no secrets
      in code/repo; dependency + patch routine.
- [ ] Backups with a tested restore; staging separate from production;
      monitoring + alerting when the AI or routing is down; rollback path.
- [ ] Load/failure behaviour defined: busy, carrier failure, AI failure
      → caller still reaches voicemail/human path, lead never silently lost.
- [ ] Partial-lead capture on hang-up; callback promised only if the
      lead was actually saved.

### 1.12 Support / SLA (agency obligations — to be agreed, not assumed)

- [ ] Support hours in Toronto time, contact channel, response targets
      by severity, escalation path — written down before go-live.
- [ ] Change process: script/knowledge changes tested, versioned,
      owner-approved where customer-facing; no silent AI behaviour changes.
- [ ] Monthly plain-words report + mistake log review with the owner.
- [ ] Incident communication: who tells the client, how fast, what
      customers experience meanwhile.
- [ ] Commercial clarity: one-time vs operating costs itemised, who pays
      which account, client owns number/accounts/data, exit + data
      export terms. No surprise charges.

### 1.13 Onboarding (agency delivery process)

- [ ] Discovery: carrier, numbers, voicemail, hours (incl. Sunday +
      holidays), service area, warranty/mobile/ADAS rules, alert contacts.
- [ ] Script + knowledge sign-off by the client before any live call.
- [ ] Test-call matrix passed: price/insurance pressure, VIN/phone
      read-back, urgency/911, hang-up, busy, after-hours, human request.
- [ ] Staff training for non-technical technicians (phone-first, simple
      words), plus a one-page cheat sheet.
- [ ] Soft launch (after-hours first), hypercare period, then full routing.
- [ ] Handover pack: how to change hours/team, who to call for support,
      what each status on the Connections page means.

---

## 2. Gap table — expected vs current build (2026-12-13)

Severity: **Blocker** = must fix before real customer calls.
**Major** = needed for a professional deliverable. **Minor** = polish.

| Area | Expected | Current state (honest) | Severity |
|---|---|---|---|
| Talk-to-AI page | Branded, plain, disclosure, never-promise, 911 | Exists, client-branded, all of the above present | — |
| Voice quality | Natural, fast, proven on real calls | Browser voice works; naturalness/latency not yet passed a listening test on real phone calls | Blocker |
| Shop phone routing | Team rings ~10 s, AI after, voicemail off, proven | Routing logic + tests exist locally; not connected to the client's carrier; ring time and voicemail race unproven | Blocker |
| Canada number | On client's own business account | Not set up; waiting on client account | Blocker |
| Sunday hours | One confirmed opening time everywhere | 10 AM vs 11 AM still unconfirmed (rule vs website differ); closing 4 PM agreed | Major |
| Technician screen | Simple list, quote flow, honest statuses | Exists with plain labels and one-tap WhatsApp quotation; personal sign-ins not live on the public pages | Major |
| Admin portal | Overview/settings/team/reports/connections/knowledge/privacy | New `apps/web/admin.html` covers all sections; settings/permissions/greeting save on-device only, not yet live for the business; page itself has no login yet and its `/admin` route still needs wiring | Major |
| Reports | Real numbers from call records | Structure exists; numbers honestly read 0 — no live call feed connected yet | Major |
| WhatsApp quotations | Consented, template-approved, technician-approved price | Tap-to-send ready (technician taps Send); auto-send + template approval pending; consent capture wording to finalise | Major |
| Email alerts | Alert on every new request | Setup pending; needs client alert address + sending switched on and delivery-proven | Major |
| Website form | Form requests into same technician list | Setup pending; form fields known, connection not built | Minor |
| Privacy (PIPEDA) | Policy/terms, retention, access/deletion, breach plan, subprocessors | Working rules documented internally; client website has no privacy policy found; retention/deletion + legal review open | Blocker |
| Recording | Off, or fully consented + noticed | Off and locked off in admin; policy for any future switch-on not yet written/approved | — |
| CASL / messaging consent | Recorded permission per customer | Permission asked in script design; consent records + template compliance not yet proven in production | Major |
| Accessibility (AODA/WCAG) | WCAG 2.2 AA quality bar; headcount duty confirmed | Pages use semantic labels, focus states, large targets, reduced-motion; no formal WCAG audit done; client headcount unconfirmed | Major |
| Bilingual | EN now; FR/others only after native testing | English only, stated honestly on pages; no other language live or faked | — |
| Security | Login, server-side roles, webhook verification, backups, monitoring | Backend auth/roles/isolation tested locally; hosted database, backups, monitoring, staging proof not yet done | Blocker |
| Support / SLA | Written hours, response targets, escalation | Not yet agreed or written for the client | Major |
| Onboarding pack | Training, cheat sheet, handover, test-call proof | Scripts/rules documented; client training + soft-launch plan not yet delivered | Major |
| Commercial | Itemised one-time + operating cost, client-owned accounts | Principle agreed (client account for Canada number); final numbers not yet presented | Major |

---

## 3. Priority fixes (in order)

### P0 — before any real customer call

1. **Client inputs round** (client): carrier + shop-line details,
   voicemail off, Sunday opening confirmation, alert WhatsApp/email,
   warranty/service-area/mobile/ADAS rules. *Proof: written answers on file.*
2. **Canada number + routing proof** (agency + client account): team-first
   ring, AI on no-answer/busy, after-hours AI, voicemail race tested.
   *Proof: recorded test-call matrix results, ring timing measured.*
3. **Voice pass** (agency): naturalness + response speed accepted in a
   listening test on real phone audio, incl. price/insurance pressure,
   read-backs, urgency/911, hang-up partial lead. *Proof: test log, zero
   never-promise violations.*
4. **Login + hosted data** (agency): technician/admin behind real sign-in,
   server-side permissions, hosted database with isolation, backups +
   restore test, monitoring. *Proof: staging test results.*
5. **Privacy pack** (agency + qualified Canadian review): website privacy
   policy/terms, retention/deletion, access/correction process, breach
   plan, subprocessor list. *Proof: pages live, review sign-off.*

### P1 — professional-deliverable completeness

6. Wire admin settings/permissions to the live backend (replace on-device
   saving), add `/admin` route, protect with owner login.
7. Connect reports to real call records; monthly owner summary template.
8. Email alerts on + delivery-proven; WhatsApp consent records + template
   approval; decide auto-send only after compliance proof.
9. Website form into the technician list.
10. WCAG audit of all three pages; confirm AODA headcount duty; publish
    accessibility feedback route.
11. Written support/SLA + commercial sheet (one-time vs operating, who
    pays what, client owns number/accounts/data, exit terms).
12. Onboarding: technician training, one-page cheat sheet, soft launch
    (after-hours first) with hypercare.

### P2 — after stable live operation

13. French, then Punjabi/Hindi/Spanish — each only after native-speaker
    and voice-quality tests; language preference + human callback path.
14. Job scheduling/calendar, payments via a PCI-compliant route, CRM sync
    — only if the client asks; never card details on AI calls or chat.
15. Recording/transcripts — only with written client approval, caller
    notice, retention/access rules and legal review; otherwise stays off.

---

## 4. What the client would ask (and the honest answers today)

- *"Is it live on my number?"* — Not yet. The AI voice is on and can be
  talked to; routing on the shop number waits on carrier details and the
  Canada number on your account.
- *"Will it quote prices or promise insurance?"* — Never. Your technician
  prices every job; the AI only collects details.
- *"Are calls recorded?"* — No. Recording is off and locked off.
- *"What do the reports show?"* — Zero today, honestly. They fill in from
  real calls once routing is connected.
- *"Who owns the number and the data?"* — You: Canada number on your
  business account, customer data exportable, settings under your control.
- *"What happens if it breaks?"* — To be written into the support/SLA
  before go-live, including the fallback so callers are never stranded.

## 5. Go-live gate (all must be true)

- [ ] Carrier routing proven by test calls (in-hours, Sunday, after-hours,
      busy, voicemail off).
- [ ] Voice listening test passed; never-promise violations = 0.
- [ ] Login-protected technician/admin; permissions enforced server-side.
- [ ] Privacy policy/terms live; retention + breach plan written; legal
      review done.
- [ ] Alert path (WhatsApp/email) delivery-proven end to end.
- [ ] Support/SLA + costs agreed in writing; client accounts in client name.
- [ ] Soft launch completed without a lost or mis-promised request.
