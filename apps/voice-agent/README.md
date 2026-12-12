# Voice Agent (Phase 4 — loop test proven, real call not yet)
Open-source route (founder decision): faster-whisper STT (MIT) + LLM brain (rules in packages/business-rules) + Kokoro/Piper female TTS + Pipecat/LiveKit transport + Telnyx/Twilio Canadian number.
English first; Punjabi/Hindi/French/Spanish auto-detect after (Punjabi OSS gap — no Piper/Kokoro Punjabi voice, Whisper Punjabi weak; needs Indic/paid test, never promise untested).
Current: `voice_loop.py` end-to-end test — transcript word-perfect on clean synthetic audio, total loop 2.80s, first-audio est. ~2.12s (target p50 ≤1.5s NOT met yet; streaming STT/LLM/TTS needed). See LOOP-RESULT.md.
Still needed: VAD/barge-in, telephony SIP + human-first routing, real LLM, production VPS (4 CPU/8GB starting guidance), lead pipeline.
