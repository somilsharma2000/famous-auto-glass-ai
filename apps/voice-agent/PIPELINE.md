# Voice pipeline — LiveKit Agents chosen (skeleton, not live)

## Choice: LiveKit Agents over Pipecat
- LiveKit Agents: Apache-2.0, Python `pip install "livekit-agents[silero]"`, native SIP telephony
  (inbound/outbound phone calls first-class), WebRTC rooms, VAD + turn detection,
  interruption/barge-in handling, self-host server free or LiveKit Cloud.
- Pipecat: BSD-2-Clause, `pipecat-ai`, transport-neutral pipeline, Twilio/Telnyx serializers,
  Silero VAD + Smart Turn. Better if we already owned telephony; we don't.
- Why LiveKit here: phone-first product + human-first routing + SIP transfer to technician
  is LiveKit's built-in path; architecture audit also named LiveKit. Pipecat stays fallback
  if Twilio WebSocket route wins on cost test.
- Caveat to verify before production: LiveKit turn-detector model licence is reportedly
  NOT Apache-2.0 — use Silero VAD only until licence verified. STT/TTS/LLM plugins are
  separate providers with own licences/costs; framework free != call free.
- Sources checked 2026-12-13: ajayk.sh LiveKit/Pipecat guide, rywalker, meetrix comparison,
  andrew.ooo framework comparison. Pin exact versions at install time from PyPI.

## What exists now
- agent.py skeleton: greeting (AI disclosure), short-ack-first list, brain loaded from
  packages/business-rules (21k chars verified), never-promise guard, urgency/911 classifier,
  lead POST /calls via API_URL/API_TOKEN (no direct DB). Guard tests 8/8 pass.
- NOT live: no LiveKit server, no keys, no STT/LLM/TTS plugged, no SIP number.

## Run local dev (when ready, no spend for self-host)
1. Self-host LiveKit server (docker) OR LiveKit Cloud free project.
2. `pip install "livekit-agents[silero]" python-dotenv`
3. Env: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, API_URL, API_TOKEN,
   plus chosen STT/LLM/TTS provider keys (OSS services: faster-whisper, Kokoro/Piper).
4. `python agent.py dev` then Agents Playground / browser room test.
5. Telephony next: SIP trunk (Telnyx/Twilio Canada number) -> LiveKit SIP dispatch rule
   -> agent room; human-first 10s stays in telephony layer before AI dispatch;
   voicemail OFF on shop phone; transfer-to-human test with result verification.

## Latency measurement plan (benchmark p50<=1.5s, p95<=2.5s)
- Log per turn: speech_end -> STT final -> LLM first token -> TTS first audio -> caller hears.
- Short ack ("Got it.") spoken immediately while LLM thinks; sentence-stream TTS.
- 100+ turns, report p50/p95, barge-in stop <=400ms in >=95%.
- Current evidence: batch loop 2.80s, streaming test in STREAMING-RESULT.md. Target NOT met yet.
