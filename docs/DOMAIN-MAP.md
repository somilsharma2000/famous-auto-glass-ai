# Famous Auto Glass — Domain Map

Toronto / GTA auto glass. AI receptionist for incoming calls.
Version: 2026-12-13. Status source: `docs/PROJECT-STATUS.md`, `docs/RULES.md`,
`docs/MASTER-SPEC.md`, `docs/REGULATIONS.md` (same date). Not legal advice.

**How to read:** every number below is a **TARGET** (acceptance gate), not a
measured result, unless marked measured. Status is honest: `Built local` =
code + tests on this machine, not hosted proof. `Live` = reachable public
page only. `Pending external` = needs client / provider / payment / legal
input the team cannot supply alone.

## 1. Locked rulings (override anything older)

| Area | Rule |
|---|---|
| Routing | Human shop phone rings first ~10s: Mon–Sat 8 AM–10 PM Toronto; Sun until 4 PM (start 10 AM vs 11 AM **unconfirmed** — website says 11 AM). AI answers if unanswered, and directly after hours. AI greeting at 11–15s acceptable; exact second is not the gate, the work happening is. Shop voicemail must be OFF or it wins the race. |
| Job of AI | Collect name, phone, VIN (optional), year/make/model, glass/service, city/intersection, mobile-service yes/no, preferred timing — enough for a human quotation. Read back phone / email / VIN. |
| Never promise | Exact or range price, insurance approval / $0 / deductible outcome, confirmed appointment or arrival time, warranty terms. Quotation price comes from a technician only. |
| Recording | OFF by default. No recording claim in greeting. On only after purpose, notice/consent wording, retention, client written approval, legal review. |
| Language | English only now. Punjabi / Hindi / French / Spanish later, each native-tested before live. Never fake fluency. |
| Brand / secrecy | Client name + red/black brand on every client-facing surface. No "demo/sample" wording client-facing. Provider/stack hidden: client gets one branded no-login Talk link only, never a provider/login link (client does web development; revealing the build method risks losing the sale). Honest limit: browser network inspection cannot be fully prevented. |
| Money | Founder: no card, no KYC, no money. Free build/demo phase. Canada number + payment later on client's own ID/card, only if client likes it. |
| Knowledge | Only famousautoglass.ca allowlist + client-confirmed facts. Never invent services, area, warranty, ADAS, or policy wording. |
| Safety | Injury / immediate danger → "call 911 now" first. Never claim emergency services were contacted. "Urgent" alone ≠ critical. AI always discloses it is AI; human escape always available. |

## 2. Expert personas (who checks what)

| Persona | Owns | Asks on every change |
|---|---|---|
| Devil's Advocate | Failure hunting | How does this break on a real call, at 11 PM, with a noisy road, a wrong VIN, a second caller? |
| Guardian | Gates, can block | Is the benchmark measured, or just claimed? Local or live? |
| Backend developer | API, DB, tenant isolation, outbox | Idempotent? Atomic? Cross-tenant leak? Retry/dead-letter? |
| Voice developer | STT/LLM/TTS, latency, barge-in | p50 measured on real speech? Guard before TTS? Partial lead on hang-up? |
| Telephony developer | Routing, carrier, SIP | Voicemail race? Busy/rejected path? DST boundary? Signature verified? |
| UI/UX designer | Talk page, technician, admin | One primary action? Phone + laptop rendered proof? No jargon, no fake buttons? |
| Client / owner | Business truth | Hours, service area, warranty, price authority, alert numbers — confirmed in writing? |
| Technician | Daily use | Can I see the lead, call back, forward on WhatsApp, send quote in under a minute? |
| Customer | Call experience | Did it understand me, read my number back, tell me the true next step? |
| Canada agency / compliance | PIPEDA, CASL, AODA, bilingual | Consent, retention, accessibility, EN/FR — reviewed, not assumed? |

## 3. Domain deconstruction

**Core problem:** calls arrive when the shop is busy or closed; a missed call
is a lost quotation. Human-first protects the relationship in hours; AI
catches overflow and after-hours so no enquiry is lost.

**Value chain:** Call → (human answers | AI collects) → Lead saved →
Technician alerted → Technician prices → Quotation sent → Customer approves →
Booking / job → Completion → Report to owner.

**In scope:** inbound reception, lead capture, technician screen, owner/admin
portal, WhatsApp/email alerts, quotation forwarding, reports, rules/knowledge
control.
**Out of scope (until separately approved):** outbound AI calling, AI-set
prices, AI-confirmed appointments, insurance claim adjudication, payment
collection, recording/transcription, non-English live voice.

### 3.1 Entities

| Entity | Key fields | Lifecycle / rule |
|---|---|---|
| Call | Provider call ID (unique), from-number, Toronto time + UTC, route taken, outcome, urgency class | INITIATED → RINGING_HUMAN → HUMAN_ANSWERED \| AI_ANSWERED → TRANSFERRED \| COMPLETED \| DISCONNECTED \| FAILED. Outcome persisted, never guessed. |
| Customer | Name, callback phone (confirmed vs caller ID), email (if needed), city / nearest intersection, message permission, language preference | Repeat caller = new lead, same customer matched by phone; never merge on name alone. |
| Vehicle | Year, make, model, trim, VIN (optional, read back, wrong VIN flagged) | Belongs to customer + lead; garbage values rejected 400, not stored. |
| Glass job (enquiry) | Service (windshield replace/repair, chip, back glass, side window, other), damage notes, mobile yes/no, preferred timing | Service list mirrors live website enquiry form; AI adds nothing unconfirmed. |
| Lead | Customer + vehicle + job + urgency + source call | NEW → CONTACTED → QUOTE_PENDING → QUOTE_SENT → APPROVED / DECLINED → CLOSED; side states NEEDS_REVIEW, UNREACHABLE, DUPLICATE_REVIEW, CANCELLED. Partial lead saved on hang-up/urgency. |
| Quotation | Technician-set price, approved_by (from auth, never caller/AI), template text, sent proof | QUOTE_SENT only after provider confirms send — recorded ≠ sent. Insurance wording carries no coverage promise. |
| Booking / Job | Scheduled time (human-confirmed), assigned technician, address/intersection, ADAS flag | PENDING_SCHEDULING → SCHEDULED → ASSIGNED → EN_ROUTE → IN_PROGRESS → WAITING_FOR_PARTS/CUSTOMER → CALIBRATION_REQUIRED → COMPLETED / CANCELLED. AI never confirms the slot. |
| Technician | Name, phone, WhatsApp, role, per-user permission overrides | Sees only own tenant; plain labels; one-tap call + WhatsApp forward. |
| Owner / Admin | Business profile, hours, routing numbers, knowledge, users/roles, alert recipients | Full business-level control; every change audit-logged. |
| Alert | Channel (dashboard/email/WhatsApp), recipient, lead ref, delivery outcome, attempts | Created atomically with lead (outbox); failed = recorded with outcome, retried, dead-lettered. No VIN in WhatsApp alert — summary + secure link. |
| Payment / Insurance | Insurance-or-own-pocket flag only; claim details are human-handled | AI records the flag, promises nothing about coverage, deductible, or premium. No card data ever in this system. |

Relationships: Call 1→0..1 Lead; Customer 1→many Vehicles/Leads; Lead 1→0..1
Quotation → 0..1 Job; Lead 1→many Alerts; Tenant (shop) isolates everything.

## 4. Section map

| Section | Features | Connections | Benchmark (TARGET) | Failure modes (Devil) | Gate (Guardian) | Status (honest) |
|---|---|---|---|---|---|---|
| Talk page (client-facing, branded, no login) | Talk to AI button, live-look red/black UI, technician screen link, honest "not switched on" state if voice unconfigured | Voice session token via own endpoint (generic URL+token, rate-limited); lead save to backend | Page loads phone + laptop; voice starts or honest error, never fake "AI joined"; zero provider names / sample wording visible | Token leak, provider revealed in UI, robotic voice judged not client-ready, cold-start silence | Founder mic test passes before client send; rendered phone+laptop proof; no-login check | Live page exists; voice tuning in progress, founder retest pending — not client-ready yet |
| Technician screen | Today's calls, lead cards (name/phone/VIN/model/glass), call customer, status steps, one-click WhatsApp forward + auto quotation template (wa.me, technician taps Send) | Backend leads API, tel: links, WhatsApp link | Lead visible ≤60s after call end; forward in ≤3 taps; readable one-handed on phone | Stale cards, DECLINED shown as Done, token-in-URL auth, example data mistaken for real | Login session required; status labels truthful; rendered mobile proof | Built local + live-look page; cards still example data until real leads flow; cross-device check pending |
| Admin portal (owner) | Calls/leads/reports, hours + routing numbers, knowledge/rules view, users/roles + custom permissions, alert recipients, AI on/off | Backend admin APIs, audit log | Owner changes hours/recipient without developer; every change audit-logged; role 403 enforced server-side | Owner locks self out, permission override leaks across tenant, unconfirmed Sunday start baked in | RBAC + tenant-isolation tests; Sunday 10 vs 11 flagged unconfirmed in UI until client confirms | Built local (permissions, reports endpoints + tabs); hosted proof pending |
| Backend / API | Atomic lead save, idempotency/dedupe, partial lead, quote endpoint (role-gated), outbox, audit log, health check | PostgreSQL (final, RLS design), voice agent save_lead tool, dashboard, email worker | Lead persistence 100% controlled cases; zero duplicate records; zero cross-tenant access; price-promise payload rejected | SQLite/local ≠ hosted Postgres, schema drift, sync save blocks audio, garbage vehicle fields 500 | Test suite green (node + E2E + voice guards, per PROJECT-STATUS 2026-12-13); hosted RLS test before real data | Built local, tests passing; Postgres schema written, never applied/tested hosted; no backup/monitoring proof |
| Voice agent | AI disclosure, intent + urgency, field capture + read-back, never-promise guard before TTS, 911 line, human escape, female English voice | Streaming STT → LLM + approved knowledge → TTS; save_lead tool to backend | Response p50 ≤1.5s; barge-in stop ≤400ms; phone/email ≥99% correct after read-back (TARGET); never-promise violations = 0 | Latency 2.19s measured base model (1.42s tiny, clean synthetic only) — target not met; guard bypass phrasings; urgency misclassify; robotic feel | 360 test calls (120 scenarios × 3) before live number; adversarial never-promise regression; founder voice test | Built local skeleton + guards tested; no live call proof; STT/LLM/TTS not yet proven in a real session |
| Telephony routing | Human-first ~10s in hours, AI after-hours/unanswered, voicemail/busy/rejected detection, press-1 screening, DST-aware schedule | Carrier forwarding or programmable number → SIP → voice agent; webhook signature verify | Routing/schedule/boundary 100% controlled tests; AI greeting 11–15s; zero simultaneous-answer races | Carrier conditional-forward ring time ~20s breaks 10s rule; voicemail answers first; loop/duplicate transfer; Sunday start wrong | Carrier behaviour tested on test number first; real number only after proof + client authorization | Routing logic built local + tested; no Canada number, no carrier proof — pending external (client ID/payment) |
| WhatsApp / email alerts | Urgent immediate alert, night leads as morning list, lead summary forward, quotation template to customer (permission recorded) | Email worker (provider keys via env; no keys = honestly skipped); WhatsApp wa.me now, Business API later | Alert ≤60s after call end (TARGET); failed notifications 100% recorded with outcome; no VIN in WhatsApp | Alert row ≠ delivered; WhatsApp needs client Meta payment method + template approval; CASL consent missing | QUOTE_SENT only on provider confirm; delivery outcome visible; consent flag checked before customer message | Email worker built local; WhatsApp auto-send pending external; one-click forward link built |
| Reports | Calls/leads counts, outcomes, urgency mix, response/alert timing, cost per completed enquiry (when real data exists) | Backend aggregates over persisted data only | Every figure traceable to a real record; zero invented metrics; Toronto timezone display, UTC stored | Example data reported as real; cost quoted from estimate as fact | Reports labelled by data source; empty state honest when no real calls | Built local (summary endpoint + tab); no real call data yet |
| Knowledge / rules | Approved website facts, dialogue scripts, never-promise list, urgency classes, versioned brain files | Voice agent prompt + guard; admin view | Zero unsupported claims in test set; rule change = version + test before live; no silent self-learning | Stale copy (old provider/recording wording), unconfirmed same-day/warranty claims repeated, pa/hi draft errors | Guardian review of every knowledge change; client confirms warranty/area/ADAS in writing | Scripts + rules written; client confirmations open (warranty, area, ADAS, mobile charges) |
| Privacy / security | Minimum collection, tenant isolation/RLS, RBAC least-privilege, PII-safe logs, secrets in env only, retention/deletion process | All providers (telephony, voice, hosting, DB, LLM) need DPA/residency review | Zero unauthorized / cross-customer access in tests; recording OFF verified; no voiceprint biometrics | Public page data mistaken for real leads, PII in logs/WhatsApp, provider data residency unknown, no privacy policy on client site | PIPEDA/Ontario legal review before real calls; retention + access/correction path defined | Controls built local (auth, isolation design); legal review, retention, DPAs pending external |
| Support / onboarding | Client setup checklist (carrier, shop phone, Sunday hours, alert contacts), test-number pilot, training for non-technical staff, incident fallback (AI down → human/voicemail plan) | Owner + technician + agency support channel | Pilot on test number passes gates before real number; staff can run screen unaided; fallback tested, not assumed | Client sends provider link onward, staff voicemail left on, no owner for alerts at night | Go-live checklist signed: routing proof, 360 calls, legal, client confirmations | Checklist written (`MISSING-CHECKLIST.md`); client inputs pending |

## 5. User journeys

**Customer (in hours, human busy):** calls shop number → human phone rings
~10s → no answer → AI greets, discloses AI, asks service + vehicle → collects
name/phone (read back), VIN optional, city/intersection, mobile yes/no,
timing → states true next step ("technician will call back with quotation")
→ lead saved, alert sent. Branches: injury/danger → 911 line first; asks
price/insurance → polite no-promise + collect details; asks human → escape
path; hangs up mid-call → partial lead saved if phone known.

**Customer (after hours):** AI answers directly, same collection, sets
expectation of next-business-hours callback unless urgent class triggers
immediate alert per owner rule.

**Technician:** alert (dashboard/email/WhatsApp summary) → opens screen →
lead card at a glance → tap Call customer → confirm details → enter price →
one-click WhatsApp quotation template → tap Send → update status
(CONTACTED → QUOTE_SENT → APPROVED/DECLINED) → job scheduled by human.

**Owner:** logs in → reports (calls, leads, outcomes) → checks missed/urgent
→ adjusts hours, routing number, alert recipients, team permissions →
reviews knowledge/rules → audit log shows who changed what.

**Agency support:** reproduce on test number → check call outcome + audit log
+ alert delivery record → fix rule/code → regression test → deploy →
re-verify rendered/live → report honestly what is local vs live. Never send
client a provider link; only the branded Talk link.

## 6. Canada specifics

| Topic | Rule for this product | Status |
|---|---|---|
| PIPEDA / Ontario privacy | Minimum necessary collection, purpose stated on call (quotation + callback), safeguards (isolation, RBAC, PII-safe logs), retention/deletion + access/correction process, provider DPAs + data residency checked. Client site needs privacy/terms pages; AI invents no policy. | Checklist written; legal review OPEN — blocks real calls |
| CASL (anti-spam) | Customer quotation messages only with recorded permission; technician alerts internal + minimal PII. WhatsApp Business template/policy approval before scaled sending. | OPEN — WhatsApp Business not set up |
| AODA accessibility | Web surfaces: keyboard access, contrast (red brand must still pass), readable type, phone + laptop. Voice: patient pacing, one question at a time, choice questions, human escape. | Design target; formal audit pending |
| Bilingual EN/FR | English only now (founder ruling). French is a later phase with native-speaker + voice-quality gate, same as Punjabi/Hindi/Spanish. Unsupported language today: record preference, offer callback, never fake fluency. Note: Ontario private business — French service is a market choice here, confirm with client/legal if any obligation applies. | Deferred by ruling |
| 911 / emergency | Injury/immediate danger → "call 911 now" first, every time (100% TARGET gate). Never claim emergency services contacted. Accident ≠ automatic emergency; clarify. | In scripts/guards; live-call proof pending |
| Timezone / DST | All routing in America/Toronto, DST-aware; UTC stored, Toronto displayed. Boundary tests at open/close and DST changeover. Sunday start 10 vs 11 unconfirmed. | Routing logic tested local; carrier proof pending |
| Telephony / KYC | Canada number on client's own ID/payment (founder no card/KYC/money). Truthful service address only. Test number first; real number after routing proof + client authorization. Inbound only; outbound AI calling not approved (do-not-call/spam rules). | Pending external |

## 7. Launch gates (all must pass, Guardian can block)

1. Founder voice test: human feel, not robotic — before client sees Talk link.
2. 360 test calls (120 scenarios × 3): never-promise = 0, 911 = 100%,
   read-back accuracy, partial-lead, urgency classes.
3. Latency p50 ≤1.5s and barge-in ≤400ms measured on real speech (TARGETS;
   current measured 2.19s base / 1.42s tiny on clean synthetic — not met yet).
4. Routing proof on test number: human-first ~10s, voicemail OFF, busy/
   rejected/after-hours paths, DST boundaries.
5. Hosted backend + Postgres RLS + login proven; backup restore tested.
6. Alert delivery proven end-to-end ≤60s (TARGET), failures recorded.
7. Client confirmations in writing: carrier, shop phone, Sunday hours,
   alert contacts, warranty, service area, ADAS/parts process.
8. Legal: PIPEDA review, CASL/WhatsApp templates, recording policy (OFF),
   privacy/terms pages.
9. Canada number + payment on client ID; pilot, then real number switch.

## 8. Open blockers (owner of each)

| Blocker | Owner |
|---|---|
| Voice human-feel tuning + founder retest | Team, then founder |
| Live voice session proof (keys, real call) | Team (free tier first) |
| Carrier, shop first-ring phone, voicemail off, Sunday 10 vs 11, alert WhatsApp/email | Client |
| Warranty / service area / ADAS / mobile-charge wording | Client |
| Canada number, WhatsApp Business payment | Client ID/card |
| Hosted Postgres/RLS, monitoring, backup proof | Team |
| PIPEDA/CASL legal review, retention policy | Client + qualified professional |

Related: `RULES.md` · `MASTER-SPEC.md` · `REGULATIONS.md` ·
`PROJECT-STATUS.md` · `FAILURE-REGISTER.md` · `MISSING-CHECKLIST.md`

## 9. Working-model process audit (2026-12-13, Devil/Guardian/client/technician/owner)

Step-by-step: what happens, what goes wrong, what to watch, benchmark, status.

| # | Process step | Mistakes that happen here | Watch / benchmark (TARGET) | Status after audit |
|---|---|---|---|---|
| 1 | Customer dials shop number | Voicemail answers before AI; carrier ring-time ≠10s; busy/rejected path untested; Sunday start wrong | Human-first ~10s, AI greeting 11–15s, routing tests 100% on test number | Logic built+tested local; carrier proof OPEN (client) |
| 2 | AI conversation | Robotic feel, 2 questions at once, price/insurance promise, VIN mis-heard, urgency misclass, language fake | One question, read-back phone/VIN, never-promise=0, 911=100%, p50 ≤1.5s | Scripts/guards tested; latency+feel OPEN (founder mic test) |
| 3 | Lead saved | Call drop = lead lost; duplicate on retry; partial fields; preferred timing/consent not stored | Persistence 100% controlled, duplicates 0, partial lead always | FIXED: partial-lead, idempotency, preferred_timing + message_consent columns |
| 4 | Technician alerted | Alert row ≠ delivered; night disturbance; VIN leaked in WhatsApp; no assignee/follow-up | Alert ≤60s, urgent immediate, night=morning list, no VIN in alert | Outbox+backoff built; assigned_to/follow_up_at + report counts FIXED; delivery proof OPEN |
| 5 | Technician calls back / fixes details | Wrong number, stale sample cards, full VIN on screen | Card readable 3s, VIN masked …last4, edit audit-logged | Built; sample-vs-real labelling behind scenes OPEN until real leads |
| 6 | Quotation | AI price, quote recorded≠sent, WhatsApp without consent (CASL), insurance $0 promise | Technician-only price, QUOTE_SENT only on confirm, explicit-no consent blocks WhatsApp link | FIXED consent gate (explicit no blocks; enquiry=implied consent to reply) |
| 7 | Customer approves → booking | **Was broken: jobs table dead, no booking endpoint, report counted declined-closed as booked** | Book only from APPROVED, human-confirmed time, no double-book | FIXED: POST /leads/:id/book, GET /jobs, jobs_booked counts real jobs |
| 8 | Job done / declined / unreachable | Dead-end statuses (QUOTE_SENT could not go unreachable/cancelled; NEW could not go quote-pending) | Every real outcome reachable, no forced fake steps | FIXED transitions widened |
| 9 | Admin / owner control | Settings device-local, no login on admin page, permission leak | Owner changes without developer, RBAC 403 server-side, audit log | Permissions/reports built local; admin login+hosted settings OPEN |
| 10 | Connections | Fake "connected" claims, provider revealed to client | Honest status per connection, provider hidden, one branded link | Admin connections honest; number/WhatsApp/hosting OPEN (client ID/payment) |
| 11 | Reports | Invented/overcounted numbers (declined=booked), demo rows in counts | Every figure traceable, demo excluded, price-promised real count | FIXED booked count; follow-up-due + unassigned-new added |
| 12 | Privacy / failure recovery | No erasure path (PIPEDA), PII in logs, crash mid-save, webhook unsigned | Erasure owner-only, atomic save, fail-closed webhooks, backup restore tested | FIXED DELETE /customers/:id; backup/legal review OPEN |

Guardian verdict: process is now internally consistent local. Launch still
blocked by external proof: founder voice test, carrier routing, hosted
backend/Postgres+login, alert delivery, client confirmations, legal review.
