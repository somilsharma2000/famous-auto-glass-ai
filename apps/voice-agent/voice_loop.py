"""Open-source voice loop proof: Piper (customer) -> faster-whisper STT
-> PLACEHOLDER rule brain (NOT an LLM) -> Piper TTS reply.
Measures latency honestly on this CPU-only box.
"""
import json, re, time, wave
from faster_whisper import WhisperModel
from piper_tts import PiperVoice

CUSTOMER_TEXT = ("Hi, my windshield cracked yesterday. "
                 "I drive a 2021 Honda Civic and I am in Scarborough.")
GREETING_TEXT = ("Thank you for calling Famous Auto Glass. I'm an AI assistant. "
                 "How can I help you today — is it a windshield repair or a replacement?")

def piper_say(voice, text, path):
    t0 = time.time()
    with wave.open(path, "wb") as wf:
        voice.synthesize_wav(text, wf)
    gen = time.time() - t0
    with wave.open(path) as wf:
        dur = wf.getnframes() / wf.getframerate()
    return gen, dur

def placeholder_brain(transcript):
    """Rule/keyword ONLY. Extracts intent/vehicle/city, asks next question.
    Real LLM is a separate decision — this proves plumbing, not intelligence."""
    t = transcript.lower()
    intent = ("windshield replacement/repair (cracked)"
              if "windshield" in t and ("crack" in t or "chip" in t or "broken" in t)
              else "unknown")
    m = re.search(r"\b(19|20)\d{2}\b.*?\b(honda|toyota|ford|nissan|hyundai|kia|mazda|subaru|jeep|ram|chevrolet|bmw|mercedes|audi|volkswagen|tesla)\s+([a-z0-9]+)", t)
    vehicle = m.group(0).title() if m else None
    cities = ["scarborough", "toronto", "mississauga", "brampton", "vaughan",
              "markham", "richmond hill", "etobicoke", "north york", "pickering", "ajax", "oshawa"]
    city = next((c.title() for c in cities if c in t), None)
    parts = []
    if vehicle and city:
        parts.append(f"Thanks — a cracked windshield on your {vehicle} in {city}, I have that noted.")
    else:
        parts.append("Thanks, I have that noted.")
    parts.append("Is the crack spreading, and would you like our mobile service to come to you?")
    return {"intent": intent, "vehicle": vehicle, "city": city,
            "reply": " ".join(parts)}

results = {}

# --- TTS setup (Piper female) ---
t0 = time.time()
voice = PiperVoice.load("en_US-amy-medium.onnx")
results["piper_load_s"] = round(time.time() - t0, 2)

gen, dur = piper_say(voice, CUSTOMER_TEXT, "customer.wav")
results["customer_wav"] = {"gen_s": round(gen, 2), "audio_s": round(dur, 2)}

# --- STT setup: base.en int8 CPU (small.en tried separately if time) ---
for model_name in ("base.en", "small.en"):
    t0 = time.time()
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    load_s = time.time() - t0
    entry = {"load_s": round(load_s, 2)}
    for label, path, known in (("greeting_kokoro", "greeting-kokoro-af-heart.wav", GREETING_TEXT),
                               ("customer", "customer.wav", CUSTOMER_TEXT)):
        t0 = time.time()
        segments, info = model.transcribe(path, beam_size=1, language="en", vad_filter=True)
        text = " ".join(s.text.strip() for s in segments).strip()
        dt = time.time() - t0
        entry[label] = {"transcribe_s": round(dt, 2), "text": text, "known": known}
    results[f"stt_{model_name}"] = entry
    del model

# --- End-to-end loop with base.en (faster) ---
model = WhisperModel("base.en", device="cpu", compute_type="int8")
# warm run already done above; measure cold-ish loop incl. reply TTS
t_loop = time.time()
t0 = time.time()
segments, _ = model.transcribe("customer.wav", beam_size=1, language="en", vad_filter=True)
transcript = " ".join(s.text.strip() for s in segments).strip()
stt_s = time.time() - t0

t0 = time.time()
brain = placeholder_brain(transcript)
brain_s = time.time() - t0

gen, dur = piper_say(voice, brain["reply"], "reply.wav")
total = time.time() - t_loop

# First-audio estimate: stream reply sentence-by-sentence; first sentence only
first_sentence = brain["reply"].split(". ")[0] + "."
gen1, dur1 = piper_say(voice, first_sentence, "reply-first-sentence.wav")

results["loop"] = {
    "transcript": transcript, "brain": brain,
    "stt_s": round(stt_s, 2), "brain_s": round(brain_s, 3),
    "reply_tts_gen_s": round(gen, 2), "reply_audio_s": round(dur, 2),
    "total_loop_s": round(total, 2),
    "first_sentence_tts_gen_s": round(gen1, 2),
    "first_audio_estimate_s": round(stt_s + brain_s + gen1, 2),
}
print(json.dumps(results, indent=2))
with open("loop-results.json", "w") as f:
    json.dump(results, f, indent=2)
