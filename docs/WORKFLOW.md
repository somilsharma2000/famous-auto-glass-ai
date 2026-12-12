# Backend workflow — decided order

1. Call arrives (Twilio) -> Toronto time check
   - Shop hours: ring human 10s -> no answer/busy -> AI
   - After hours: AI direct
2. AI conversation (ElevenLabs Agents, English female first)
   - Disclose AI, minimum questions, collect form fields + damage/insurance/timing
   - Read back phone/email/VIN, never promise price/slot/coverage
   - Urgency: normal / today / accident / injury-danger -> 911 instruction
3. Call ends -> structured lead saved (database) -> technician card appears
4. Alert: WhatsApp/email (urgent immediate, night normal = morning list)
5. Technician: Call customer -> Send quotation (types only price) -> Job booked -> Done
6. Failure paths: AI down -> partial lead + team alert + sorry message; duplicate webhook -> one record only
7. Later: Punjabi/Hindi/French/Spanish auto-detect, real client number, 360 test gate, go-live

Build order: trial account -> English voice test -> test number routing -> lead card wiring -> client demo -> languages -> production hardening.
