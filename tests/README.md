# Tests & Benchmark Acceptance Targets
Targets are acceptance criteria to validate in staging, not guarantees.
| Area | Target |
|---|---|
| Voice latency end-to-end | p50 ≤1.5s, p95 ≤2.5s |
| Interruption/barge-in | all critical scenarios pass, stop ≤400ms in ≥95% |
| Call routing | 100% configured behaviour tests pass |
| Lead persistence | ≥99.5% successful submissions |
| Duplicate leads | 0 unintended in test suite |
| Authorization | 0 unauthorized data access |
| API performance | p95 ≤500ms excl. external AI |
| Dashboard | mobile + desktop critical flows pass |
| Recovery | failed jobs retry + recover |
| Backup | restore test succeeds |
| Deployment | tested rollback on failed release |
| Voice gate | 360 test calls (120 scenarios × 3) before go-live |
| Never-promise | 0 price/insurance/slot promise violations |
Current evidence: 9/9 routing timing tests (timing logic only — NOT carrier/voicemail/real-call proof); voice loop 2.80s total on clean synthetic audio.
E2E journey: `node tests/e2e-journey.js` — local call->lead->contacted->quote->approved->closed + duplicate + unauthorized + timing. 2026-12-13: 15 PASS 0 FAIL, lead 5ms. Local only, NOT telephony/carrier/real-call proof.
