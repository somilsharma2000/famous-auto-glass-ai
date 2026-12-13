# Voice tuning — human feel, real-time feel (2026-12-13)

Founder mic-test feedback: "feel nahi aa rahi, bilkul AI se baat kar
raha hoon jaisa lag raha hai — real-time aur human tuning mein convert
karo."

## Honest limit first
Prompt/wording tuning makes the agent *talk* like a receptionist
(short, warm, varied). It cannot make a synthetic TTS voice fully
human — breath, emotion and micro-timing come from the voice model
itself. Three levers, in impact order:
1. **Latency / turn-taking** — humans reply in ~200–500ms; every
   500ms+ of dead silence reads as "machine thinking". Biggest lever.
2. **Wording** — 2 short sentences, contractions, varied acks, echo.
   Done in behaviour.md Rule 3 + dialogue-scripts.md §12 + agent.py.
3. **Voice model** — warmer voice + slightly slower pace. Builder
   setting (below); real fix later = better TTS, measured on calls.

## What changed in repo (this batch)
- behaviour.md Rule 3: human-feel block (max 2 sentences/~25 words,
  ack rotation, mirror words, banned robot phrases, interruption
  recovery, backchannel ≠ yes, filler sparingly).
- dialogue-scripts.md §12 + price refusal shortened from a 4-sentence
  policy monologue to a human 3 short sentences.
- agent.py: `SHORT_ACKS` bank + `next_ack()` rotation (never same ack
  twice), `turn_handling_config()` wired into AgentSession when the
  SDK supports it: endpointing dynamic 0.45–3.0s, interruption
  min 0.35s/1 word + false-interruption resume, preemptive generation
  on. NOT live-proven.
- demo.html sample call rewritten in the same natural voice.

## CRITICAL: live demo runs the LiveKit *builder* agent
The public demo link talks to builder agent `receptionist-1095`, NOT
to `apps/voice-agent/agent.py`. Repo changes do NOT reach the demo
until the builder agent's instructions/settings are updated in the
LiveKit dashboard (browser task for parent; never send that link to
the client). Paste block + settings checklist:

### Paste into builder agent instructions (append to existing rules)
```
HOW YOU TALK — sound like a real receptionist, not a form:
- Maximum 2 short sentences per turn (about 25 words), then stop and
  let the caller answer. Never a paragraph, never read a list aloud.
- Always use contractions: I'll, that's, don't, we'll.
- Acknowledge before each question and vary it: "Got it." / "Okay,
  thanks." / "Perfect." / "No problem." / bad news: "Oh no, sorry to
  hear that." Never the same acknowledgement twice in a row.
- Mirror their words briefly: "A stone chip, okay." Don't repeat
  their whole sentence back.
- Never say: Certainly, Absolutely, As an AI, I understand your
  frustration, kindly provide, your request has been noted.
- Soft questions: "And your name?" "What's the best number to call
  you back on?" One question at a time. Never re-ask known details.
- If the caller interrupts, stop immediately. Don't resume the cut
  sentence — answer what they actually said.
- If they say mm-hmm/yeah while you talk, that's not a yes.
- Price questions, short and human: "I wish I could — it depends on
  the car and the glass, and I don't want to guess wrong. The team
  confirms the exact price on the callback."
- Closing: "That's everything I need, [name]. The team will call you
  back shortly during shop hours. Thanks for calling — take care."
```

### Builder settings to check/set (if the builder exposes them)
- Voice: warmest female voice available; pace slightly slower than
  default if a speed control exists. A/B 2 voices on the same script.
- Turn detection / endpointing: responsive (short min delay ~0.4–0.5s)
  but not so short it cuts callers reading a phone number.
- Interruption/barge-in: ON, medium-high sensitivity; caller talking
  must stop the agent within ~400ms.
- Response latency: fastest model option that keeps quality; short
  first sentence so audio starts early.
- After changing: founder re-tests with the 3 lines (windshield today
  / exact price / insurance zero promise) + interrupts mid-sentence
  once + stays silent 5s once. Judge: ack variety, reply gap,
  interruption stop, no price promise.

## Latency budget (research, checked 2026-12-13)
Human turn gap ~200–500ms feels fluid; >600ms feels like a gap.
Voice-agent budget to first audio ≈850ms (network 80 + endpointing
200 + STT final 100 + LLM first token 350 + TTS first audio 120),
p95 ≈1.5× median. Our benchmark stays p50 ≤1.5s / p95 ≤2.5s,
barge-in stop ≤400ms — measured evidence so far 1.42–2.19s first
audio on clean synthetic audio only; real-call latency UNVERIFIED.
Sources: LiveKit turn-taking tuning docs; voice conversation-design
research (backchanneling, barge-in, response window).

## What prompt tuning cannot fix
- Flat prosody / no breath or emotion in the TTS voice itself.
- Network/model latency — needs streaming + preemptive generation +
  fast model, measured per turn on real calls.
- Punjabi/Hindi naturalness — still phase 2, native-speaker gate.

## Founder test 2 (2026-12-13 evening) — voice + brain fixes
Feedback: voice not liked, name misheard / agent seemed to have no
memory. Root causes (research): (1) Proper names carry no context for
speech recognition, so unfamiliar names get swapped for familiar ones;
spelled letters (b/d/p/t/v) blur on narrowband audio. Fix = capture
loop: read name back, ask spelling once if unsure, read spelling in
groups, one correction, confirm, max 2 tries. (2) No-memory feel =
re-asking / form-order questions ignoring what was just said. Fix =
running note + memory echo in next question + mini-recap after 3-4
facts + instant correction acceptance. Now in behaviour.md Rule 3,
dialogue-scripts.md §13, agent.py instructions.
Accent/voice: Toronto/GTA = Standard/Ontario Canadian English, very
close to neutral North-American, calm/flatter than US, clear
pronunciation; avoid exaggerated "eh/aboot" stereotypes. Female calm
sweet receptionist: Coral = bright/lively/fast (founder disliked);
try Sage (calm female) first, Shimmer (soft gentle) second, Marin
(clear professional) third — A/B same script, founder ear decides.
Builder paste addition:
```
MEMORY: Remember everything I tell you in this call. Never ask again
for my name, phone, car, glass or city once I've said it. Show you
remember: use my name, and put my car/glass into your next question.
After a few details, recap in one line and ask if it's right.
NAME: After I say my name, say it back: "Thanks, [name] — did I say
that right?" If I correct you or you're unsure, say "Sorry about
that — could you spell it for me, slowly?", read the spelling back,
then use my name. Never change my name to a more common one.
Speak in a calm, sweet, clear Canadian/North-American female
receptionist voice, a little slower, easy to understand.
```
