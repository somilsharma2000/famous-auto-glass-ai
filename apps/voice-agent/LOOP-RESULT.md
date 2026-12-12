# Open-source voice loop test — result (2026-12-13)

Machine: this Muse box, CPU only, shared/loaded (4 vCPU visible, ~7.8GB RAM). Numbers are this-box numbers, not a dedicated server promise.

## What was proven
Full loop ran end-to-end: customer WAV → STT transcript → placeholder rule brain → reply text → TTS reply WAV.
Script: `voice_loop.py`, raw numbers: `loop-results.json`.

## STT — faster-whisper (MIT licence), int8 CPU
Installed `faster-whisper 1.2.1`. Note: needed `av==15.1.0` pin (av 19 breaks its decode call).

| Model | Load | Greeting WAV (8.3s audio) | Customer WAV (7.5s audio) | Accuracy vs known text |
|---|---|---|---|---|
| base.en | 3.31s | 2.57s | 1.40s | Exact words both files |
| small.en | 130.38s (incl. first download) | 4.52s | 3.21s | Exact words both files |

- Customer sentence (Piper-generated): "Hi, my windshield cracked yesterday. I drive a 2021 Honda Civic and I am in Scarborough." — transcribed word-perfect by both models.
- Honest limit: clean synthetic speech is the easiest case. Real phone audio, accents, noise, Punjabi/Hindi code-mixing are NOT proven by this test. base.en is the latency pick; small.en is ~2.3x slower for no gain on clean audio.

## Brain — PLACEHOLDER, not intelligence
Rule/keyword script only: extracted intent = windshield cracked, vehicle = 2021 Honda Civic, city = Scarborough, produced next question. Runs in ~0.000s. Real LLM (self-hosted small model vs API) is a separate decision and will add latency + cost; do not present this brain as the product brain.

## TTS reply — Piper en_US-amy-medium (female)
- Reply: "Thanks — a cracked windshield on your 2021 Honda Civic in Scarborough, I have that noted. Is the crack spreading, and would you like our mobile service to come to you?"
- Generated in 1.48s for 10.7s audio (~7x faster than speech). First sentence alone: 0.80s.
- Kokoro int8/fp16 variant: skipped — full Kokoro already measured ~1.3x slower than real-time on this CPU (previous test); Piper is the real-time pick on weak CPU, Kokoro needs faster CPU/GPU.
- Licences: piper-tts GPL-3.0-or-later + per-voice licence to confirm before commercial use; Kokoro Apache-2.0; faster-whisper MIT; Whisper model weights MIT.

## End-to-end timing (base.en + placeholder brain + Piper)
- STT: 1.32s · Brain: ~0s · Reply TTS (full): 1.48s
- **Total loop: 2.80s** from finished customer WAV to finished reply WAV
- **First-audio estimate with sentence streaming: ~2.12s** (STT 1.32 + first-sentence TTS 0.80)
- Real call adds: network/telephony latency, endpointing/VAD wait (knowing customer finished), LLM time. Target p50 ≤1.5s is NOT met by this batch test; streaming STT (partial transcripts while customer speaks) + streaming LLM/TTS is how that gap closes — not proven here.

## What a real-time call still needs (not built/tested here)
1. Transport/orchestration: Pipecat (BSD-2) or LiveKit Agents (Apache-2.0) — streaming audio in/out, turn-taking.
2. VAD + barge-in: customer interrupts → AI stops ≤400ms target. Untested.
3. Telephony: SIP trunk / Twilio / Telnyx Canada number + human-first 10s routing + voicemail-off on shop phone.
4. Real LLM brain with approved knowledge, never-promise rules, form-field capture, read-back.
5. Streaming STT partials to cut the 1.32s batch STT wait.
6. Punjabi/Hindi/French/Spanish: Piper/Kokoro have no Punjabi TTS; Whisper Punjabi accuracy poor — separate unsolved problem.
7. Server: this box is a test machine, not 24/7 production. Dedicated VPS near Toronto + monitoring/backup needed.
8. Lead pipeline: transcript → structured lead → technician card + WhatsApp/email alert ≤60s.

## Honest quality verdict
Plumbing works and is fast enough on CPU for English demo purposes: perfect transcript on clean audio, reply audio in ~1.5s, total loop 2.8s. Voice quality is the weak point — Piper Amy sounds generated/robotic vs ElevenLabs-class voices; founder already judged it not real-human. This loop proves the open-source route is buildable and cheap; it does not prove client-impressing voice quality, real-phone accuracy, interruption handling, or multilingual support. Those need the transport + LLM + real-call test next.
