"""Streaming-variant latency test: STT (batch, as proxy) + first-sentence TTS.
5 runs each, median/max. Also tiny.en accuracy vs base.en on customer.wav.
Honest scope: no real streaming STT partials / LLM / telephony here.
First-audio = STT_time + brain(~0 placeholder) + first_sentence_TTS_time.
In a real streaming pipeline STT partials overlap customer speech, so this
batch number is an upper bound, not a live-call measurement.
"""
import json, re, statistics, time, wave
from faster_whisper import WhisperModel
from piper_tts import PiperVoice

CUSTOMER_KNOWN = ("Hi, my windshield cracked yesterday. "
                  "I drive a 2021 Honda Civic and I am in Scarborough.")
REPLY = ("Thanks — a cracked windshield on your 2021 Honda Civic in Scarborough, "
         "I have that noted. Is the crack spreading, and would you like our "
         "mobile service to come to you?")
# Sentence split (simple, deterministic)
sentences = [s.strip() for s in re.split(r'(?<=[.?!])\s+', REPLY) if s.strip()]
first_sentence = sentences[0]
print("sentences:", sentences)

def norm(t):
    return re.sub(r'[^a-z0-9 ]', '', t.lower()).split()

def wer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    # Levenshtein on words
    d = [[0]*(len(h)+1) for _ in range(len(r)+1)]
    for i in range(len(r)+1): d[i][0] = i
    for j in range(len(h)+1): d[0][j] = j
    for i in range(1, len(r)+1):
        for j in range(1, len(h)+1):
            d[i][j] = min(d[i-1][j]+1, d[i][j-1]+1,
                          d[i-1][j-1] + (0 if r[i-1] == h[j-1] else 1))
    return round(d[len(r)][len(h)] / max(len(r), 1), 3)

def stt_runs(model_name, runs=5, vad=True):
    t0 = time.time()
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    load = time.time() - t0
    times, text = [], ""
    for i in range(runs):
        t0 = time.time()
        segments, _ = model.transcribe("customer.wav", beam_size=1,
                                       language="en", vad_filter=vad)
        text = " ".join(s.text.strip() for s in segments).strip()
        times.append(round(time.time() - t0, 3))
    del model
    return {"model": model_name, "vad_filter": vad, "load_s": round(load, 2),
            "runs_s": times, "median_s": round(statistics.median(times), 3),
            "max_s": max(times), "transcript": text,
            "wer_vs_known": wer(CUSTOMER_KNOWN, text)}

results = {"first_sentence": first_sentence}

# TTS first sentence, 5 runs (model loaded once, as in production)
voice = PiperVoice.load("en_US-amy-medium.onnx")
tts_times, dur = [], 0
for i in range(5):
    t0 = time.time()
    with wave.open("streaming-first-sentence.wav", "wb") as wf:
        voice.synthesize_wav(first_sentence, wf)
    tts_times.append(round(time.time() - t0, 3))
with wave.open("streaming-first-sentence.wav") as wf:
    dur = round(wf.getnframes() / wf.getframerate(), 2)
results["tts_first_sentence"] = {
    "runs_s": tts_times, "median_s": round(statistics.median(tts_times), 3),
    "max_s": max(tts_times), "audio_s": dur}

# STT variants
results["stt_base_en"] = stt_runs("base.en", vad=True)
results["stt_base_en_novad"] = stt_runs("base.en", vad=False)
try:
    results["stt_tiny_en"] = stt_runs("tiny.en", vad=True)
except Exception as e:
    results["stt_tiny_en"] = {"error": str(e)[:300]}

# First-audio combos (median STT + median first-sentence TTS, brain ~0)
tts_med = results["tts_first_sentence"]["median_s"]
for k in ("stt_base_en", "stt_base_en_novad", "stt_tiny_en"):
    if "median_s" in results[k]:
        results[k]["first_audio_median_s"] = round(results[k]["median_s"] + tts_med, 3)
        results[k]["first_audio_worst_s"] = round(results[k]["max_s"] + results["tts_first_sentence"]["max_s"], 3)

print(json.dumps(results, indent=2))
with open("streaming-results.json", "w") as f:
    json.dump(results, f, indent=2)
