# Backend workflow — decided order

1. Call arrives (carrier, TBD client-paid) -> Toronto time check
   - Shop hours: ring human 10s -> no answer/busy -> AI
   - After hours: AI direct
2. AI conversation (LiveKit agent, English only now; female calm voice)
   - Disclose AI, minimum questions, collect form fields + damage/insurance/timing
   - Read back phone/email/VIN, never promise price/slot/coverage
   - Urgency: normal / today / accident / injury-danger -> 911 instruction
3. Call ends -> structured lead saved (database) -> technician card appears
4. Alert: WhatsApp/email (urgent immediate, night normal = morning list)
5. Technician: Call customer -> Send quotation (types only price) -> Job booked -> Done
6. Failure paths: AI down -> partial lead + team alert + sorry message; duplicate webhook -> one record only
7. Later: Punjabi/Hindi/French/Spanish auto-detect, real client number, 360 test gate, go-live

Build order: phase continuity (docs/PHASE-CONTINUITY.md) — Phase 0 audit -> 1 -> 2 -> 3 -> 4 voice gate (founder retest) -> 5 -> 6 -> 7 pilot. No phase skip.
