# Streaming-variant latency test — result (2026-12-13)

Machine: Muse box, CPU only, shared/loaded (4 vCPU). This-box numbers only.
Script: `streaming_test.py`, raw: `streaming-results.json`. 5 runs each, median reported.
Previous batch loop: 2.80s total, first-audio est. 2.12s. Target: p50 ≤1.5s.

## Method (honest scope)
STT is still BATCH on finished `customer.wav` (7.5s clean synthetic speech) — no
streaming partials, no LLM (placeholder brain ~0s), no telephony/network, no
endpointing wait. First-audio = STT median + first-sentence Piper TTS median.
Real call adds LLM + endpointing + network, but real streaming STT partials
overlap customer speech and claw back most STT time. Net: indicative, not proof.

## Numbers
| Variant | STT median (max) | Transcript WER | + first-sentence TTS 0.731s = first-audio median (worst) |
|---|---|---|---|
| base.en int8, VAD on | 1.458s (1.630) | 0.0 exact | **2.189s (2.623)** |
| base.en int8, VAD off | 1.287s (1.704) | 0.0 exact | **2.018s (2.697)** |
| tiny.en int8, VAD on | 0.692s (0.736) | 0.0 exact | **1.423s (1.729)** |

- First sentence: "Thanks — a cracked windshield on your 2021 Honda Civic in
  Scarborough, I have that noted." Piper TTS median 0.731s for 6.36s audio.
- tiny.en downloaded first time (load 36.95s incl. download; cached after).
- Accuracy: tiny.en = base.en = word-perfect on THIS clean synthetic file.
  That proves nothing about accents, phone noise, names, phone numbers/VIN —
  tiny models degrade first exactly there. Do not pick tiny on this evidence.

## Extra lever tested: acknowledgement-first reply design
Short first sentence spoken while rest generates:
| First sentence | TTS median | base.en first-audio | tiny.en first-audio |
|---|---|---|---|
| "Thanks, I have that noted." | 0.285s | 1.743s | 0.977s |
| "Thanks — a cracked windshield, I have that noted." | 0.378s | 1.836s | 1.070s |
| Full first sentence (above) | 0.731s | 2.189s | 1.423s |

## Verdict vs p50 ≤1.5s
- base.en + full sentence: NOT met (2.19s median, batch STT).
- tiny.en + full sentence: met on median (1.42s) but worst run 1.73s, and
  accuracy risk untested on real speech — not a safe production pick yet.
- Design fix (short ack first) + tiny: 0.98s median — comfortable, same caveat.
- None of this includes LLM time. A real LLM first-token + sentence will add
  roughly 0.3–1s+ depending on model/hosting (estimate, unmeasured here).

## Next levers, in order
1. **Real streaming pipeline (LiveKit Agents / Pipecat)** — streaming STT
   partials overlap speech; endpointing + barge-in measured on real audio.
   This is the biggest lever; batch numbers above overstate STT wait.
2. **Reply design** — short acknowledgement first sentence (proven above:
   saves ~0.45s vs full sentence), LLM streams sentence-by-sentence to TTS.
3. **Dedicated server near Toronto** (not this shared box) — removes CPU
   contention; re-measure base.en there before dropping to tiny.en.
4. **GPU server** — only if volume/quality demands; earlier research: GPU
   always-on ~US$200+/mo, not justified for one shop at ~300 AI min/mo.
5. **Paid streaming STT/TTS** — if OSS accuracy (accents/Punjabi) or voice
   quality fails client demo; per-minute cost small at this volume.
6. Accuracy gate before any tiny.en use: test set with GTA accents, phone
   numbers, VIN, names, background noise; WER + field accuracy vs base.en.
