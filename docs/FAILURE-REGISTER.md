# Failure Register — possible mistakes, errors, problems + how each is solved

Version: 2026-12-13. Rule: mistakes listed first, then avoided. Every new
failure found in testing/live calls is added here within 24h with its fix and
the test that proves it. Status labels are honest: FIXED-LOCAL = proven in
local tests only; OPEN = not solved/proven yet.

## A. Call routing / telephony
| # | Failure | Effect | Prevention / fix | Status |
|---|---|---|---|---|
| A1 | Shop voicemail answers before AI (voicemail race) | Customer trapped in voicemail, AI never runs | Shop voicemail OFF (client confirmed removal); AMD machine≠human; press-1 screening option; deliberate voicemail-ON fail test on test number | OPEN — needs real carrier test |
| A2 | Human + AI answer simultaneously | Confusion, double audio | Single dial leg with timeout; AI only on no-answer/busy/failed; routing tests 100% | Logic tested 9/9; carrier OPEN |
| A3 | AI greeting too late/early vs 10s ring | Customer hangs up / human cut off | Founder accepted greeting 11–15s; tune dial timeout on test number (buffer trap: timeout 10 ≈ greeting ~15s; default 5) | OPEN — tune live |
| A4 | Busy / phone off / out of coverage treated as answered | Lost lead | Busy/failed/unreachable → AI; completed-without-screening = ANSWERED_UNVERIFIED, never assumed human | FIXED-LOCAL (routing tests) |
| A5 | Transfer claimed success but failed | Caller in silence | Verify transfer result; on failure name+phone+priority callback; never report false success | OPEN — telephony pending |
| A6 | DST / timezone boundary wrong (Toronto vs server UTC) | Wrong human/AI hours | America/Toronto schedule, UTC stored, Toronto displayed; boundary tests 7:59/8:00, 21:59/22:00, Sun 9:59/10:00, 15:59/16:00 | FIXED-LOCAL |
| A7 | Sunday hours conflict (client 10–4 vs website 11–4) | Wrong routing + wrong info | Client confirmation pending; AI never quotes website hours meanwhile | OPEN — client input |
| A8 | Carrier forwarding/porting not supported as assumed | Real number cannot route | Test number first; carrier feasibility before any real-number switch; no switch without proof | OPEN — carrier unknown |
| A9 | Telnyx account limits (Trial = India numbers only; Verified needed for Canada) | Cannot buy Canada test number | India number $8.50 > $5 trial balance, so Telnyx trial cannot fund demo; founder has no card/money/KYC (2026-12-13) — demo = browser voice/trial, Canada number + payment on client's ID after demo approval | OPEN — client-paid path |

## B. Conversation / AI brain
| # | Failure | Effect | Prevention / fix | Status |
|---|---|---|---|---|
| B1 | AI promises price / insurance $0 / slot / arrival / warranty | Legal + trust damage | Never-promise rules + scripts + backend rejects `price_promised_by_ai` (422 + DB CHECK); 0 violations gate. QA 2026-12-13 probe: 31/31 bypass phrasings were ALLOWED (bucks, deductible waived, premium, fully covered, warranty years, in stock, % off, recording claim, emergency-contacted, legal-to-drive, minute promises, repair/replace decision); guard hardened + refusal false-positives fixed ("can't promise coverage", "feel free" were blocked); regression tests `test_qa_regression.py` | Guard FIXED-LOCAL (29/29 voice tests); live-call proof OPEN; regex guard cannot catch invented address/rating — prompt+knowledge allowlist still primary |
| B2 | Hallucinated business facts (address, rating, stock, OEM) | Wrong info to customer | Approved knowledge allowlist only; unknown → "team will confirm"; legacy wrong-number page banned | Written; call tests OPEN |
| B3 | Wrong phone/email/VIN captured | Callback fails, wrong glass | Digit read-back + confirmation before verified; VIN chunks+NATO, I/O/Q check, max 2 retries then unverified flag; wrong VIN always flagged | Written; accuracy tests OPEN |
| B4 | Re-asking known fields / interrogation | Long call, hang-up | Capture-all-from-one-sentence rule; only missing essentials; one question at a time | Written; tests OPEN |
| B5 | Language mis-detect / fake Punjabi fluency | Garbled call, trust loss | English demo first; pa/hi/fr/es only after native-speaker + voice tests; unsupported → callback offer | OPEN — Punjabi OSS voice unsolved |
| B6 | Latency too high (caller talks over silence) | Unnatural, barge-in chaos | Short-ack-first; streaming STT/TTS; target p50 ≤1.5s p95 ≤2.5s, barge-in stop ≤400ms | NOT MET: first-audio 2.19s base / 1.42s tiny (clean synthetic only) |
| B7 | Accent/noise/Bluetooth mishearing | Wrong fields | Choice rephrase once, then mark missing; accent/noise test set in 360 gate | OPEN |
| B8 | Prompt injection / discount / private-number fishing | Leak, fake offer | Stay-in-role script; no private data in prompt; test scenario 28 | Written; tests OPEN |
| B9 | Urgency misclassify ("urgent"=critical, or injury missed) | Wrong alert / safety risk | 4 classes; clarifying question; injury/danger → 911 first sentence, 100% gate; never claim services contacted. QA 2026-12-13: classifier missed child/pet locked in, break-in in progress, hurt, smoke (scenarios 25–26 = normal); bare "today" false-high; "nobody hurt" negation added. All fixed + regression tests | Classifier FIXED-LOCAL; live 911 behaviour OPEN (see B12) |
| B10 | Recording mentioned while OFF / recorded without consent | Privacy breach | Recording OFF default; disclosure only via approved `{{recording_notice}}`; policy+legal approval before enabling; guard now also blocks "being recorded" claims (negation-safe) | FIXED in scripts+guard local; policy OPEN |
| B11 | Elderly/upset caller rushed or argued with | Complaint | Patience rules, complaint branch, human escape always | Written; tests OPEN |
| B12 | 911 line / after-hours greeting exist but not wired live | Injury caller may not hear 911 first; night caller gets daytime greeting | `emergency_line()` never called — 911 relies on LLM prompt only; `classify_urgency` runs only on summary at save time; entrypoint always speaks daytime `GREETING` (`GREETING_AFTER_HOURS` added QA 2026-12-13, unselected). Fix: transcript hook → critical = interrupt + speak 911 line; routing context selects greeting | OPEN — needs live-session wiring + proof |
| B13 | Preferred timing has no backend column | Requested time lost / buried | `preferred_timing_plain` in lead-schema.json but no server/SQLite/Postgres column; agent folds it into summary text (interim). Fix: add column end-to-end (API+schema+dashboard) | OPEN — interim workaround local |

## C. Backend / data
| # | Failure | Effect | Prevention / fix | Status |
|---|---|---|---|---|
| C1 | Duplicate lead from webhook retry | Technician double-calls | Idempotency by (tenant, provider_call_id); webhook_events ledger; duplicate returns existing | FIXED-LOCAL (tests) |
| C2 | Partial write / crash mid-save | Lead without call, lost customer | Atomic transaction (customer+vehicle+call+lead+notification+outbox+audit); crash-simulation test: 0 rows → retry exactly 1 | FIXED-LOCAL |
| C3 | Call drops mid-conversation | Lost enquiry | Partial lead saved as soon as name/phone known (urgent: immediately); callback promised only if saved | FIXED-LOCAL logic; live OPEN |
| C4 | Cross-tenant / unauthorized access | Privacy breach | Tenant-scoped queries + Postgres RLS (ENABLE+FORCE, app.tenant_id); cross-tenant 404, role 403; approved_by from auth identity, spoof blocked | FIXED-LOCAL; hosted RLS test OPEN |
| C5 | Invalid status jump (NEW→CLOSED) | Broken workflow | State machine enforced, invalid = 409 | FIXED-LOCAL |
| C6 | Alert not delivered / duplicate alert | Technician misses job / spam | Outbox pattern, retry+backoff, dedupe; urgent repeat once after 15 min; night normal = morning list | Outbox built; delivery worker OPEN (WhatsApp/email not built) |
| C7 | PII leak in logs/alerts (VIN in WhatsApp) | Privacy breach | PII-safe logs; alerts = summary + secure link, no VIN; least-privilege roles | Written; hosted audit OPEN |
| C8 | DB/hosting outage, no backup | All leads lost | Managed Postgres, backups + restore drill, rollback plan — must be tested, not assumed | OPEN — not hosted yet |
| C9 | Secrets in repo / chat | Account compromise | No tokens in repo; secure vault flows; server refuses start without token | FIXED-LOCAL |
| C10 | Demo/sample data shown as real | False reporting | Demo labelled; dashboard figures only from persisted data | FIXED in demo |
| C11 | AI role could PATCH lead status / POST quote price (no role check) | AI sets price = never-promise breach | owner/technician-only on status+quote, AI gets 403; regression test | FIXED-LOCAL 2026-12-13 audit |
| C12 | Agent urgency values (`accident`/`high`) ≠ backend enum | Lead POST 400, lost lead | Agent returns `accident_related`/`high_priority`; post_lead validates; tests | FIXED-LOCAL 2026-12-13 audit |
| C13 | Schema-invalid enums/types stored locally (e.g. paying='self') | Postgres migration/hosting explodes | Server validates enums/types/lengths mirroring schema.sql CHECKs; 400 | FIXED-LOCAL 2026-12-13 audit |
| C14 | CI ran syntax checks only, never tests | Broken code merges green | CI runs backend+routing+audit tests, E2E, voice guards | FIXED in ci.yml (push may need workflow scope) |
| C15 | Dashboard guessed place/paying when null | Technician misled | Null = "not told yet / not asked yet", never invented | FIXED-LOCAL 2026-12-13 audit |

## D. Product / operations
| # | Failure | Effect | Prevention / fix | Status |
|---|---|---|---|---|
| D1 | Technician confused by CRM jargon | System unused | Plain labels (Today's calls, New customer, Send quotation); card readable ~3s; phone-first | Demo built; real-user test OPEN |
| D2 | Quote sent without technician approval / insurance $0 wording | Wrong commitment | Technician types price + approves; insurance template has no $0 promise | Local quote endpoint; send channel OPEN |
| D3 | Night alerts wake technician for normal leads | Alert fatigue, system muted | Normal night = morning list (8 AM / Sun 10 AM); urgent immediate + 1 repeat | Written; worker OPEN |
| D4 | Cost runaway (long calls, GPU self-host) | Loss per client | Short replies, API models not GPU (~US$0.002/call est. vs GPU US$504–650/mo), usage alerts/caps | Estimates labelled; live cost OPEN |
| D5 | "Done" claimed without proof | Founder/client misled | Benchmark gates: 360 test calls, routing 100%, rendered/live proof, local vs live labelled | Standing rule |
| D6 | Model "learns" wrongly / silent drift | Quality decay | No self-learning: call review → mistake list → rules fix → test → live, versioned in GitHub | Standing rule |
| D7 | Licence trap in OSS components | Legal/commercial block | Per-component licence audit (XTTS/F5 non-commercial banned; Piper per-voice; LiveKit Apache-2.0, turn-detector verify) | Research done; recheck per upgrade |

## Gate before real number
360 test calls (120×3) pass · routing/boundary 100% on test number ·
never-promise 0 · emergency 100% · lead+alert ≤60s · backup restore +
rollback tested · pilot/shadow first. Until then: demo/prototype only.

## E. Quality batch 2026-12-13 (client + technician + Devil personas)
| # | Failure | Fix | Status |
|---|---|---|---|
| E1 | Dashboard login phishable via ?api=attacker link | Only localhost dev api param allowed; never link-supplied address | FIXED-LOCAL + test |
| E2 | API failure fell back to sample customers | API mode shows empty + retry, never samples | FIXED-LOCAL + test |
| E3 | WhatsApp 10-digit number missing country code; full VIN in team forward | Normalize to 1+10 digits; VIN masked …last4 | FIXED-LOCAL + test |
| E4 | View-only role could mint quote WhatsApp link any price | /whatsapp requires quotes.send | FIXED-LOCAL |
| E5 | Reports included demo rows; price-promised hard-coded 0 | Demo excluded; real count query | FIXED-LOCAL |
| E6 | Demo copy over-promised (no call lost, Sunday 10 fact, person always, 2 questions at once) | Honest copy, Sunday 10-or-11 confirm, one question at a time, VIN mentioned | FIXED-LOCAL + test |
| E7 | Demo token spend abuse (per-IP in-memory only, data publish) | Audio-only, canPublishData false; global budget/CAPTCHA still needed before public push | PARTIAL — OPEN |
| E8 | Webhooks fail open without token; partial-lead drop loss; alert worker no scheduler/backoff | See QUALITY-FRAMEWORK gates G4/G5 | OPEN — next batch, gates real number |

## F. Quality batch 2 — 2026-12-13 (Devil + client + technician)
| # | Failure | Fix | Status |
|---|---|---|---|
| F1 | Webhook fail-open without token (E8) | Production: no token/public URL = 503 refuse | FIXED-LOCAL + test |
| F2 | Partial lead lost on AI fail / caller drop <10s (E8) | Direct DB partial save idempotent by CallSid + alert outbox | FIXED-LOCAL + test |
| F3 | Alert worker no scheduler/backoff (E8) | Scheduler (60s) + backoff 1/5/15/60m, FAILED after 5 | FIXED-LOCAL + test; hosted cron OPEN |
| F4 | Demo spend abuse rotating IPs (E7) | Global daily cap DEMO_DAILY_CAP (default 200, per instance) | PARTIAL — provider cap OPEN |
| F5 | Technician cannot fix wrong name/number/glass | Fix details sheet + PATCH /leads/:id/details, leads.edit, audit, VIN unverified | FIXED-LOCAL + test |
| F6 | Quote stuck QUOTE_PENDING after WhatsApp send | "I sent it" confirm button + endpoint; never assumed sent | FIXED-LOCAL + test |

## G. Quality batch 3 — 2026-12-13 (Devil + client + technician + customer)
| # | Failure | Fix | Status |
|---|---|---|---|
| G1 | Demo talk data goes nowhere (builder agent free-form, no save endpoint) but page implied request appears on technician screen — client tests, sees nothing, trust lost | Page + call-end status now honest: demo details NOT saved, will NOT appear; sample labelled as real-system example. Real wiring (agent save_lead → hosted backend → dashboard) still OPEN, gates client demo claim | PARTIAL — copy FIXED, wiring OPEN |
| G2 | Sample call never asked phone yet read it back; order ≠ dialogue-scripts | Phone ask + digit read-back before car, summary close | FIXED + test |
| G3 | Dashboard samples broke own rules: "team is busy/on another call", 2 questions at once, unconditional mobile service, exact "rang 10 seconds", fake Listen/recording, team-answered note with AI transcript | All sample lines rewritten to rules; Listen = recording off honest | FIXED + test |
| G4 | Maria sample mismatch demo (windshield) vs dashboard (back glass), same phone | Synced to one story | FIXED + test |
| G5 | Dashboard WhatsApp forward sent FULL VIN (server masked, dashboard didn't); customer wa.me missing +1; escaped entities in message | VIN …last4, waPhone +1 normalize, plain-text decode | FIXED + test |
| G6 | Reports UI hard-coded Prices promised = 0 despite server real count | UI uses server field, — if missing | FIXED + test |
| G7 | behaviour.md Rule 2 said switch to Punjabi/Hindi — contradicts English-only ruling inside same prompt; agent summary omitted features/intersection/911/read-backs/message permission | Rule 2 rewritten English-only; agent_instructions full sync | FIXED + test |
| G8 | "Female voice" claimed on demo, voice gender unverified (Marin) | Claim removed until founder mic test verifies | FIXED + test |
| G9 | Quote price 0/negative accepted in demo UI | >0 validation both modes | FIXED-LOCAL |

## Master audit 2026-12-13 (Dept 1/2/3, separate)
Full evidence register: docs/MASTER-PRODUCTION-AUDIT.md — F-01..F-21 backend,
V1..V21 voice/AI, U1..U21 frontend/ops, FL01..FL40 financial. P0 deduplicated
fix order in Combined section. Verdict: NOT safe for real calls; local tests
83/83 + E2E 15/15 + voice 34 green = local logic only.
