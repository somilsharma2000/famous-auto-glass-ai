# Infrastructure
Environments mandatory and separate: Local / Staging / Production (separate DB, secrets, phone numbers, webhooks, storage). Staging never touches real customers.
Candidates: Cloudflare Pages/Workers/R2/Access/Turnstile/WAF; VPS container hosting for voice agent; Postgres/Supabase; Telnyx/Twilio telephony.
No production deploy without acceptance gate + rollback plan.
