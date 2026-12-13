# Vapi concept vs LiveKit Agents — latency adoption (2026-12-13)

Founder retest: 6–7s silence, every reply starts "Got it", wants
greeting-first real-time conversation. Studied Vapi, adopted concepts
into our LiveKit stack (not switching to Vapi: paid/managed, founder
ruled open-source/LiveKit final).

## Concept map
| Vapi | LiveKit equivalent | Adopted |
|---|---|---|
| firstMessage + firstMessageMode=assistant-speaks-first (prebuffered greeting) | `session.say(GREETING, allow_interruptions=True)` on join | Short greeting-first, interruptible |
| startSpeakingPlan.smartEndpointingPlan (LiveKit/Vapi model; waitSeconds) | Turn detector + endpointing dynamic min/max delay | min 0.45→**0.3s**, max 3.0→**2.5s** |
| transcriptionEndpointingPlan onPunctuation/onNoPunctuation/onNumber | STT endpointing + dynamic mode | Dynamic adapts to pause rhythm |
| stopSpeakingPlan numWords/voiceSeconds/backOffSeconds; acknowledgementPhrases ignored | interruption min_duration/min_words, false-interruption resume, adaptive mode | min_duration 0.35→**0.2s**, min_words 1, resume on |
| Streaming STT→LLM→TTS, partial tokens to TTS | Preemptive generation (+preemptive TTS) | Both ON (wasted compute on cancel accepted) |
| Smaller model short turns, prompt prefix caching | Slim compiled prompt (~2.1k chars), gpt-4o-mini default | Already; keep prompt byte-stable |
| Tool async / request-start filler | save_lead in thread, one filler max | Already; no ack-first filler |

## Why 6–7s happened (honest)
Live demo runs the LiveKit **Builder** agent (realtime model, default
turn handling, no endpointing/interruption knobs exposed), not this
repo agent. Repo tuning cannot affect the demo until builder settings
change or repo agent is deployed as the live agent. Endpointing wait
is usually the biggest perceived-latency chunk, then LLM TTFT + TTS
TTFB. Target p50 ≤1.5s still NOT proven live.

## No-"Got it" rule
Answer directly first; ack at most every other turn, varied, never
"Got it" opener. Hello → greet back + ask what happened to glass.

Sources: Vapi voice-pipeline-configuration docs (GitHub VapiAI/docs),
LiveKit turn-taking tuning docs, LiveKit agents 1.5 release notes.
