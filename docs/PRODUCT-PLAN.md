# Famous Auto Glass — Open-Source Product Plan (founder decision 2026-12-13)

## Product kya hai
Ek AI receptionist + simple technician dashboard.
Customer call kare -> shop hours me pehle insaan 10s -> na uthaye to AI -> AI jaankari le -> technician ko card + alert -> technician price bhejkar job book kare.

## Hisse (sab open-source/free, sirf phone number ka chhota kharcha)
- Sunna (STT): faster-whisper
- Dimaag (LLM): chhota open model ya sasta API, rules/guide hum design karenge
- Bolna (TTS): Kokoro/Piper female voice
- Call jodna: Pipecat/LiveKit + Telnyx/Twilio number (Canada)
- Dashboard + data: Cloudflare Pages/Workers/D1/R2 (free/$5)
- Alerts: email free, WhatsApp baad me

## Seekhna kaise hoga (honest)
Model khud-ba-khud nahi seekhta. Seekhna matlab:
1. Har call ka record (kya bola, kya galti hui)
2. Hafte me review: galti list -> rules/script/knowledge sudhar
3. Test calls dobara -> sudhar confirm -> live
4. Zyada data ho to baad me fine-tune (alag step, permission ke saath)
Recording default OFF; transcript/notes se seekhenge, client permission se.

## Rules/guide design
- Greeting, ek baar me ek sawaal, chhote jawab
- Price/insurance/slot ka jhootha promise kabhi nahi
- Phone/email/VIN read-back confirm
- Urgent/accident alag, chot/khatra = 911
- Insaan se baat chahiye to transfer/escalate
- Sirf approved website jaankari

## Operate kaise karoge (founder/client)
- Ek link: dashboard (Today's calls) — phone par khulega
- Nayi call aaye to card + alert; Call customer / Send quotation (sirf price) / Job booked / Done
- Tumhara kaam: sirf dekhna aur client ko report; system chalana, sudharna, test karna Muse ka kaam
- Settings simple: AI on/off, alert number, shop hours

## Banane ka order
1. Voice loop test (chal raha hai) — latency + quality number
2. Browser demo: mic se baat karke test (bina phone number)
3. Dashboard ko asli data se jodna (Cloudflare)
4. Test number par asli call demo
5. Client demo -> paisa confirm -> asli number live
6. Punjabi/Hindi/French/Spanish auto-detect add
7. 360 test gate, phir production

## Kharcha (estimate)
Demo ~US$0-15. Production 100 calls/mo: server/Cloudflare ~US$5-25 + number/minutes ~US$5-10 + dimaag tokens mamuli. Awaaz free.
