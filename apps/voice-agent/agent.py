"""Famous Auto Glass voice agent — LiveKit Agents, English only (founder ruling
2026-12-13; multilingual later).

HONEST STATUS: code ready for keys, NOT live-proven. Needs LiveKit Cloud
free account (LIVEKIT_URL/API_KEY/API_SECRET) + STT/LLM/TTS provider keys
in env. Guard functions pure + unit-tested.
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

# --- LiveKit wiring: ready for keys, imported lazily ---
# Env: LIVEKIT_URL/API_KEY/API_SECRET (LiveKit Cloud free), OPENAI_API_KEY
# (STT+LLM+TTS default), API_URL/API_TOKEN (backend, role ai).
# Swap providers via env later; English only this phase.
def agent_instructions() -> str:
    return (load_brain() + "\n\nENGLISH ONLY. Short replies, one question at a "
            "time. Collect: name, phone (read back), email, city, vehicle "
            "year/make/model, glass + damage, mobile or shop, insurance or "
            "paying, preferred time. VIN optional. Then call save_lead tool.")

def build_session():  # pragma: no cover - needs livekit-agents + keys
    from livekit.agents import Agent, AgentSession, function_tool
    from livekit.plugins import openai, silero
    class Receptionist(Agent):
        def __init__(self):
            super().__init__(instructions=agent_instructions())
        @function_tool()
        async def save_lead(self, caller_phone: str, customer_name: str = "",
                            email: str = "", city: str = "", vehicle_year: int = 0,
                            vehicle_make: str = "", vehicle_model: str = "",
                            service_needed: str = "", damage_type: str = "",
                            summary: str = "") -> str:
            """Save the enquiry once essentials are collected and read back."""
            lead = {"provider": "livekit", "caller_phone": caller_phone,
                    "customer_name": customer_name or None, "email": email or None,
                    "city": city or None, "vehicle_year": vehicle_year or None,
                    "vehicle_make": vehicle_make or None,
                    "vehicle_model": vehicle_model or None,
                    "service_needed": service_needed or None,
                    "damage_type": damage_type or None,
                    "summary_two_lines_plain": summary or None,
                    "provider_call_id": os.environ.get("CALL_ID", caller_phone),
                    "urgency_class": classify_urgency(summary),
                    "price_promised_by_ai": False}
            post_lead({k: v for k, v in lead.items() if v is not None})
            return "Saved. Tell the caller the technician will confirm and send a quotation."
    session = AgentSession(
        vad=silero.VAD.load(),
        stt=openai.STT(language="en"),
        llm=openai.LLM(model=os.environ.get("LLM_MODEL", "gpt-4o-mini")),
        tts=openai.TTS(voice=os.environ.get("TTS_VOICE", "shimmer")))  # female voice
    return session, Receptionist()

async def entrypoint(ctx):  # pragma: no cover - live only
    await ctx.connect()
    session, agent = build_session()
    await session.start(agent=agent, room=ctx.room)
    await session.say(GREETING)

if __name__ == "__main__":  # pragma: no cover
    if os.environ.get("LIVEKIT_URL"):
        from livekit.agents import WorkerOptions, cli
        cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
    else:
        print("Code ready — set LIVEKIT_URL/API_KEY/API_SECRET + provider keys. See PIPELINE.md")
        print("Brain loaded chars:", len(load_brain()))
