# Rules & Regulations — compliance checklist (not legal advice)

Version: 2026-12-13. This is an engineering checklist, NOT legal advice.
Canadian privacy/telecom review by a qualified professional is required
before real customer calls. Items marked OPEN block go-live.

## 1. AI disclosure
- AI always discloses it is an AI in the first sentence, every call.
- Never pretend to be human; honest answer if asked. Human escape always.
- Status: in scripts (`dialogue-scripts.md`); call-test proof OPEN.

## 2. Recording & transcripts
- Recording OFF by default. No recording/transcript promise in greeting.
- Enable only after: purpose, caller notice/consent wording, retention +
  deletion period, access control, client written approval, legal review.
- If enabled: approved notice via `{{recording_notice}}` only, exact wording.
- Status: OFF; policy OPEN (client + legal).

## 3. Privacy — PIPEDA / Ontario (review required)
- Collect minimum necessary: name, phone, email (if needed), vehicle, city/
  intersection, service, timing, insurance-or-own-pocket. VIN optional.
- Purpose stated on call: quotation + callback. Message permission asked
  before text/email quotation.
- Safeguards: tenant isolation/RLS, RBAC, PII-safe logs, no VIN in WhatsApp
  alerts (summary + secure link), secrets in vault/env only.
- Retention/deletion + customer access/correction process: OPEN — define
  periods, export/deletion path, data residency/DPA with each provider
  (Telnyx, LiveKit/hosting, Postgres, LLM/STT/TTS) before live.
- No voiceprint/biometric identification. No sale/sharing of customer data.
- Client website has no privacy policy found (2026-12-12 audit) — client
  needs privacy/terms pages; AI must not invent policy statements.

## 4. Messaging (SMS/WhatsApp/email alerts & quotations)
- Technician alerts: internal, minimal PII. Customer quotation messages:
  only with recorded permission, technician-approved price, no insurance
  $0/coverage promise in template.
- CASL (Canada anti-spam) + WhatsApp Business policy/template approval:
  verify before sending customer messages at scale. Status: OPEN
  (WhatsApp/WABA not set up; Canada rate unverified).

## 5. Consumer-protection / claims discipline
- Never-promise list is a compliance control: no exact/range price, no
  insurance coverage/$0/deductible/premium claims, no confirmed slot/arrival/
  same-day guarantee, no warranty terms until client approves written
  wording, no OEM/stock/ADAS-included claims, no legal advice.
- Approved knowledge only (website allowlist + client-confirmed facts);
  legacy wrong-number page banned. Unconfirmed claims (same-day, free
  mobile, lifetime warranty, ratings, years) must not be repeated by AI.
- Status: scripts written; client confirmations OPEN (warranty, mobile
  charges, service area, same-day conditions, ADAS/parts process).

## 6. Emergency / safety
- Injury/immediate danger → "call 911 now" first, 100% gate. Never claim
  emergency services contacted. Accident ≠ automatic emergency; "urgent"
  alone ≠ critical (clarifying question).
- No driving-safety/legal advice beyond urging caution.

## 7. Telephony / provider rules
- Test number first; real business number switched only after routing proof
  (human-first, voicemail OFF, busy/failed paths) + client authorization.
- Telnyx account must reach Verified for Canada numbers (address done
  2026-12-13; card/KYC/mobile/2FA/AI-evaluation pending). Truthful service
  address only — no fake details for KYC/tax.
- Caller ID, call-forwarding/porting per carrier rules; carrier feasibility
  OPEN. Respect do-not-call / spam rules: AI is inbound-only; any outbound
  callback is human/technician-initiated unless separately approved+reviewed.

## 8. Accessibility & language fairness
- Patient pacing, one question at a time, choice questions, human escape.
- Languages phase-gated: English first; Punjabi/Hindi/French/Spanish only
  after native-speaker + voice quality tests. Never fake fluency; record
  language preference + callback for unsupported languages.

## 9. Data governance inside the product
- Customer data lives in PostgreSQL only — never in MD files/repo.
- Brain changes (rules/knowledge/scripts) versioned in GitHub; improvement =
  call review → mistake list → fix → test → live. No silent self-learning,
  no fine-tuning on call data without permission + review.
- Audit log on lead/quote/job changes; quote approval identity from auth,
  never caller/AI-supplied.

## 10. Open legal/client items (blockers, honest)
PIPEDA/Ontario review · recording/transcript policy · retention/deletion ·
provider DPAs/residency · CASL/WhatsApp templates · warranty wording ·
privacy/terms pages on client site · Sunday hours + holiday schedule ·
carrier/porting confirmation. Full list: `docs/MISSING-CHECKLIST.md`.
