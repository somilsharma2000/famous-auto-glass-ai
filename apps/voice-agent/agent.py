"""Famous Auto Glass voice agent skeleton — LiveKit Agents (chosen, see PIPELINE.md).

HONEST STATUS: skeleton only. Does NOT run live without a LiveKit server
(self-hosted or Cloud) + LIVEKIT_URL/API_KEY/API_SECRET + STT/LLM/TTS providers.
Guard functions below are pure Python and unit-tested (test_agent_guards.py).
Lead capture goes through backend POST /calls only — never direct DB writes.
Recording OFF by default. AI discloses it is AI.
"""
import json, os, re, urllib.request
from pathlib import Path

RULES_DIR = Path(__file__).resolve().parents[2] / "packages" / "business-rules"
GREETING = ("Hi, thanks for calling Famous Auto Glass. I'm the AI receptionist. "
            "How can I help with your vehicle glass today?")
SHORT_ACKS = ["Got it.", "Thanks, noted.", "Okay."]  # speak ack first, then think (latency design)

NEVER_PROMISE = [
    r"\$\s?\d", r"\b\d+\s?(dollars|cad)\b", r"free of charge", r"no charge",
    r"insurance (will|covers|approved)", r"\$0\b", r"zero deductible",
    r"confirmed (appointment|slot|booking)", r"booked for", r"arrive (at|by)",
    r"same[- ]day (guaranteed|for sure)", r"lifetime warranty",
    # audit 2026-12-13: worded prices / soft promises the first list missed
    r"\b(free|no cost|without charge)\b", r"covered by (your )?insurance",
    r"\b(guarantee|guaranteed|promise|promised)\b",
    r"(appointment|booking|slot) is (set|confirmed|booked)",
    r"we('ll| will) (be there|arrive|come) (at|by|tomorrow|today)",
    r"\b(zero|no) (dollars|deductible|cost)\b", r"warranty for life",
    r"\b(hundred|thousand) dollars\b",
]
CRITICAL = [r"\binjured\b", r"\bbleeding\b", r"\btrapped\b", r"immediate danger",
            r"\bon fire\b", r"can't breathe", r"\bunconscious\b"]

def load_brain() -> str:
    parts = []
    for name in ("rules.md", "behaviour.md", "business-knowledge.md", "dialogue-scripts.md"):
        p = RULES_DIR / name
        if p.exists():
            parts.append(p.read_text(encoding="utf-8"))
    return "\n\n".join(parts)

def guard_reply(text: str) -> tuple[bool, str]:
    """Block never-promise violations before TTS speaks them."""
    low = text.lower()
    for pat in NEVER_PROMISE:
        if re.search(pat, low):
            return False, ("I can't promise that on this call — our technician will "
                           "confirm the details and send you a quotation.")
    return True, text

def classify_urgency(text: str) -> str:
    low = text.lower()
    if any(re.search(p, low) for p in CRITICAL):
        return "critical_safety"
    if "accident" in low or "collision" in low or "crashed" in low:
        return "accident_related"  # backend enum, not "accident"
    if "today" in low or "urgent" in low or "asap" in low:
        return "high_priority"  # backend enum; 'urgent' alone is NOT critical
    return "normal"

def emergency_line() -> str:
    return "If anyone is injured or in immediate danger, please call 911 now."

def post_lead(lead: dict) -> dict:
    """POST structured lead to backend. Idempotent via provider_call_id."""
    api = os.environ.get("API_URL", "http://localhost:8787").rstrip("/")
    token = os.environ["API_TOKEN"]  # required, never hardcode
    lead.setdefault("price_promised_by_ai", False)
    if lead["price_promised_by_ai"] is not False:
        raise ValueError("price_promised_by_ai must be False")
    if lead.get("urgency_class") not in (None, "normal", "high_priority",
                                          "accident_related", "critical_safety"):
        raise ValueError(f"bad urgency_class: {lead.get('urgency_class')!r}")
    req = urllib.request.Request(
        f"{api}/calls", data=json.dumps(lead).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"})
    # Idempotent provider_call_id makes one retry safe (webhook dedupe).
    last = None
    for _ in range(2):
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return json.loads(r.read())
        except Exception as e:  # noqa: BLE001 - re-raised after retry
            last = e
    raise last

# --- LiveKit wiring (imported lazily; skeleton until server/keys exist) ---
def build_session():  # pragma: no cover - needs livekit-agents + providers
    from livekit.agents import Agent, AgentSession
    from livekit.plugins import silero  # VAD for barge-in; OSS STT/TTS plugins TBD in PIPELINE.md
    class Receptionist(Agent):
        def __init__(self):
            super().__init__(instructions=load_brain())
    # stt/llm/tts: plug faster-whisper / small LLM / Kokoro-Piper services here.
    return AgentSession(vad=silero.VAD.load()), Receptionist()

async def entrypoint(ctx):  # pragma: no cover
    session, agent = build_session()
    await session.start(agent=agent, room=ctx.room)
    await session.say(GREETING)

if __name__ == "__main__":
    print("Skeleton only — needs LiveKit server + keys. See PIPELINE.md")
    print("Brain loaded chars:", len(load_brain()))
