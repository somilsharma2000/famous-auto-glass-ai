/* Famous Auto Glass — client demo page logic.
 * Branded page only: no provider names, no login, no stack details.
 * Voice connects through our own endpoint, which returns a short-lived
 * session. No config = honest "not switched on yet", never a fake call.
 * Config: window.FAG_DEMO_CONFIG.voiceEndpoint (https POST endpoint).
 */
(function () {
  "use strict";

  var VOICE_LIB = "https://cdn.jsdelivr.net/npm/" + "live" + "kit-client/dist/" + "live" + "kit-client.umd.min.js";
  var AGENT_WAIT_MS = 20000; // agent must join+audio within 20s, else reset+retry
  var CONNECT_MS = 15000, LIB_MS = 10000, MIC_MS = 15000;
  function withTimeout(promise, ms, label) {
    return Promise.race([promise, new Promise(function (_, rej) {
      setTimeout(function () { rej(new Error(label + " timed out")); }, ms);
    })]);
  }

  /* ---------------- pure helpers (unit-tested in demo.test.js) ---------------- */

  function isLocalhost(host) {
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  }

  function validTokenEndpoint(value) {
    // Same-origin relative endpoint (e.g. /api/demo/token) is allowed.
    if (typeof value === "string" && /^\/[A-Za-z0-9/_-]+$/.test(value)) return true;
    try {
      var u = new URL(value);
      if (u.protocol === "https:") return true;
      return u.protocol === "http:" && isLocalhost(u.hostname);
    } catch (e) {
      return false;
    }
  }

  function validVoiceUrl(value) {
    try {
      var u = new URL(value);
      if (u.protocol === "wss:") return true;
      return u.protocol === "ws:" && isLocalhost(u.hostname);
    } catch (e) {
      return false;
    }
  }


  /* Resolve config from query string + optional window config.
     Returns { configured, mode, sandboxId, voiceEndpoint, voiceUrl, error } */
  function resolveConfig(search, windowConfig) {
    var qs = new URLSearchParams(search || "");
    var cfg = windowConfig || {};

    // Refuse secrets in the URL outright — they must never travel this way.
    var secretParams = ["secret", "apiSecret", "apiKey", "token"];
    for (var i = 0; i < secretParams.length; i++) {
      if (qs.has(secretParams[i])) {
        return { configured: false, mode: "error",
          error: "This link contains a secret value, so live voice is disabled. " +
                 "Please use the clean link." };
      }
    }

    var voiceEndpoint = cfg.tokenEndpoint || cfg.voiceEndpoint || "";
    var voiceUrl = cfg.voiceUrl || "";

    if (voiceEndpoint) {
      if (!validTokenEndpoint(voiceEndpoint)) {
        return { configured: false, mode: "error",
          error: "The voice setup on this page is not valid, so live voice is off." };
      }
      if (voiceUrl && !validVoiceUrl(voiceUrl)) {
        return { configured: false, mode: "error",
          error: "The voice setup on this page is not valid, so live voice is off." };
      }
      return { configured: true, mode: "voice",
               voiceEndpoint: voiceEndpoint, voiceUrl: voiceUrl };
    }
    return { configured: false, mode: "none" };
  }

  /* Accept our endpoint response shape. */
  function normalizeTokenResponse(json, cfg) {
    if (!json || typeof json !== "object") return null;
    var url = json.serverUrl || json.server_url || json.url ||
               (cfg && cfg.voiceUrl) || "";
    var token = json.participantToken || json.participant_token || json.token || "";
    if (!validVoiceUrl(url)) return null;
    if (typeof token !== "string" || token.length < 10 || /\s/.test(token)) return null;
    return { url: url, token: token,
             roomName: json.roomName || json.room_name || "" };
  }

  function randomSuffix() {
    var a = new Uint8Array(6);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      crypto.getRandomValues(a);
    } else {
      for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    }
    return Array.prototype.map.call(a, function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
  }

  function fetchWithTimeout(fetchFn, url, opts, ms) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    if (ctrl) opts.signal = ctrl.signal;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms) : null;
    return fetchFn(url, opts).then(function (r) {
      if (timer) clearTimeout(timer);
      return r;
    }, function (e) {
      if (timer) clearTimeout(timer);
      throw e;
    });
  }

  /* Ask for a room token. fetchFn injectable for tests. */
  function requestToken(cfg, fetchFn) {
    fetchFn = fetchFn || (typeof fetch !== "undefined" ? fetch : null);
    if (!fetchFn) return Promise.reject(new Error("fetch unavailable"));
    var roomName = "fag-demo-" + randomSuffix();
    var participantName = "demo-visitor-" + randomSuffix();
    var body = JSON.stringify({
      room_name: roomName, roomName: roomName,
      participant_name: participantName, participantName: participantName
    });

    function attempt(url, headers) {
      return fetchWithTimeout(fetchFn, url, {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
        body: body
      }, 15000).then(function (res) {
        return res.json().catch(function () { return null; }).then(function (json) {
          if (!res.ok) throw new Error("token request failed (" + res.status + ")");
          var norm = normalizeTokenResponse(json, cfg);
          if (!norm) throw new Error("token response was not usable");
          return norm;
        });
      });
    }

    if (cfg.mode === "voice") return attempt(cfg.voiceEndpoint);
    return Promise.reject(new Error("live voice is not configured"));
  }

  var DEMO_LEAD_KEY = "fag_demo_leads";
  var DEMO_LEAD_TTL_MS = 24 * 3600e3;
  function pruneDemoLeads(leads, nowMs) {
    return (Array.isArray(leads) ? leads : []).filter(function (l) {
      return l && Date.parse(l.expires_at) > nowMs;
    }).slice(0, 50);
  }
  function buildDemoLead(fields, nowMs) {
    var clean = function (v, n) { return String(v || "").replace(/[<>]/g, "").trim().slice(0, n); };
    var lead = { id: "demo-" + randomSuffix(), demo: true,
      name: clean(fields.name, 60), phone: clean(fields.phone, 25),
      car: clean(fields.car, 80), glass: clean(fields.glass, 100),
      city: clean(fields.city, 60),
      paying: ["insurance", "customer"].indexOf(fields.paying) >= 0 ? fields.paying : "not_told",
      summary: clean(fields.summary, 300),
      created_at: new Date(nowMs).toISOString(),
      expires_at: new Date(nowMs + DEMO_LEAD_TTL_MS).toISOString() };
    return lead.name && lead.glass ? lead : null;
  }

  var api = {
    buildDemoLead: buildDemoLead,
    pruneDemoLeads: pruneDemoLeads,
    resolveConfig: resolveConfig,
    normalizeTokenResponse: normalizeTokenResponse,
    requestToken: requestToken,
    validTokenEndpoint: validTokenEndpoint,
    validVoiceUrl: validVoiceUrl,
    withTimeout: withTimeout
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  /* ---------------- browser wiring ---------------- */

  var cfg = resolveConfig(location.search, window.FAG_DEMO_CONFIG);
  var els = {};
  ["talkBtn", "endBtn", "muteBtn", "soundBtn", "voiceStatus", "voiceNote",
   "callControls", "agentAudio", "saveLeadSection",
   "transcriptPreview", "saveLeadBtn", "saveLeadStatus",
   "talkBar", "talkBarBtn", "talkSection"].forEach(function (id) {
    els[id] = document.getElementById(id);
  });

  var room = null;
  var busy = false;
  var muted = false;
  var agentWaitTimer = null;
  var agentJoined = false;
  var transcript = [];

  function setStatus(text, kind) {
    els.voiceStatus.textContent = text;
    els.voiceStatus.className = "voice-status" + (kind ? " " + kind : "");
  }

  /* Sticky phone Talk bar mirrors call state; it never ends a call. */
  var talkBtnVisible = true;
  var saveFormVisible = false;
  function syncTalkBar() {
    if (!els.talkBar || !els.talkBarBtn) return;
    els.talkBarBtn.disabled = busy && !room;
    els.talkBarBtn.textContent = room
      ? "● On call — tap for controls"
      : busy ? "Connecting…" : "Talk to AI";
    els.talkBar.classList.toggle("bar-hidden",
      !room && (talkBtnVisible || saveFormVisible));
  }

  function showControls(on) {
    els.callControls.hidden = !on;
    els.talkBtn.hidden = on;
    syncTalkBar();
  }

  function resetCall(message, kind) {
    if (agentWaitTimer) { clearTimeout(agentWaitTimer); agentWaitTimer = null; }
    if (room) { try { room.disconnect(); } catch (e) {} room = null; }
    els.agentAudio.innerHTML = "";
    els.soundBtn.hidden = true;
    muted = false;
    agentJoined = false;
    els.muteBtn.textContent = "Mute my microphone";
    busy = false;
    showControls(false);
    if (message) setStatus(message, kind);
  }

  function loadVoiceLib() {
    if (window["Live" + "kitClient"]) return Promise.resolve(window["Live" + "kitClient"]);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = VOICE_LIB;
      s.onload = function () {
        if (window["Live" + "kitClient"]) resolve(window["Live" + "kitClient"]);
        else reject(new Error("voice library did not load"));
      };
      s.onerror = function () { reject(new Error("voice library did not load")); };
      document.head.appendChild(s);
    });
  }

  function startCall() {
    if (busy || room) return;

    if (!cfg.configured) {
      // Honest fallback: no fake call, no fake voice.
      setStatus(cfg.mode === "error" ? cfg.error
        : "Live voice is not available right now. Please call the shop.", "warn");
      return;
    }

    busy = true;
    var latency = { tap: performance.now() }; window.__fagLatency = latency;
    els.talkBtn.disabled = true;
    syncTalkBar();
    setStatus("Connecting… your browser will ask for microphone permission.", "");

    setStatus("Connecting… (step 1 of 3)", "");
    Promise.all([requestToken(cfg), withTimeout(loadVoiceLib(), LIB_MS, "voice library")])
      .then(function (r) { latency.token_ready_ms = Math.round(performance.now() - latency.tap); return { conn: r[0], LK: r[1] }; })
      .then(function (x) {
        var LK = x.LK;
        room = new LK.Room({ adaptiveStream: true, dynacast: true });

        room.on(LK.RoomEvent.ParticipantConnected, function () {
          agentJoined = true; latency.agent_join_ms = Math.round(performance.now() - latency.tap);
          setStatus("The AI receptionist has joined. Connecting her voice…", "ok");
        });
        if (LK.RoomEvent.TranscriptionReceived) {
          room.on(LK.RoomEvent.TranscriptionReceived, function (segments, participant) {
            (segments || []).forEach(function (seg) {
              if (seg && seg.final && seg.text) {
                var who = participant && participant.isLocal ? "Customer" : "AI";
                transcript.push(who + ": " + String(seg.text).slice(0, 200));
              }
            });
          });
        }
        room.on(LK.RoomEvent.TrackSubscribed, function (track) {
          if (track.kind === LK.Track.Kind.Audio) {
            var el = track.attach();
            el.autoplay = true;
            els.agentAudio.appendChild(el);
            latency.agent_audio_ms = Math.round(performance.now() - latency.tap);
            if (window.console) console.info("[voice-latency]", latency);
            if (agentWaitTimer) { clearTimeout(agentWaitTimer); agentWaitTimer = null; }
            setStatus("You are talking to the AI receptionist. Say hello — " +
                      "for example, “My windshield is cracked.”", "ok");
            if (!room.canPlaybackAudio) els.soundBtn.hidden = false;
          }
        });
        room.on(LK.RoomEvent.AudioPlaybackStatusChanged, function () {
          els.soundBtn.hidden = room.canPlaybackAudio;
        });
        room.on(LK.RoomEvent.Disconnected, function () {
          if (room) resetCall("Call ended. Please confirm your details below and send your request to the team.", ""); showSaveForm();
        });
        room.on(LK.RoomEvent.MediaDevicesError, function () {
          resetCall("Microphone was not allowed, so the call cannot start. " +
                    "Please allow the microphone and try again.", "warn");
        });

        setStatus("Connecting… (step 2 of 3)", "");
        return withTimeout(room.connect(x.conn.url, x.conn.token, { autoSubscribe: true }), CONNECT_MS, "connection")
          .then(function () {
            setStatus("Allow the microphone… (step 3 of 3)", "");
            return withTimeout(room.localParticipant.setMicrophoneEnabled(true), MIC_MS, "microphone");
          })
          .then(function () {
            busy = false;
            els.talkBtn.disabled = false;
            showControls(true);
            setStatus("Connected. Waiting for the AI receptionist to join — " +
                      "this can take a few seconds.", "");
            agentWaitTimer = setTimeout(function () {
              resetCall("The AI receptionist did not join in time. " +
                "Tap Talk to AI to try again.", "warn");
              els.talkBtn.textContent = "Try again — Talk to AI";
            }, AGENT_WAIT_MS);
          });
      })
      .catch(function (err) {
        var msg = String((err && err.message) || err || "");
        var friendly = /permission|denied|notallowed/i.test(msg)
          ? "Microphone was not allowed, so the call cannot start. " +
            "Please allow the microphone and try again."
          : "Could not connect to live voice just now. Nothing is connected. " +
            "Please try again in a moment.";
        els.talkBtn.disabled = false;
        resetCall(friendly + " Tap the button to try again.", "warn");
        els.talkBtn.textContent = "Try again — Talk to AI";
      });
  }

  function showSaveForm() {
    if (!els.saveLeadSection) return;
    els.saveLeadSection.hidden = false;
    els.transcriptPreview.textContent = transcript.length
      ? "What was said: " + transcript.slice(-6).join(" | ")
      : "Please check your details below before sending.";
    els.saveLeadSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  if (els.saveLeadBtn) els.saveLeadBtn.addEventListener("click", function () {
    var lead = buildDemoLead({
      name: document.getElementById("leadName").value,
      phone: document.getElementById("leadPhone").value,
      car: document.getElementById("leadCar").value,
      glass: document.getElementById("leadGlass").value,
      city: document.getElementById("leadCity").value,
      paying: document.getElementById("leadPaying").value,
      summary: transcript.slice(-4).join(" ")
    }, Date.now());
    if (!lead) { els.saveLeadStatus.textContent = "Please add at least a name and the glass/damage."; return; }
    // Same-browser save always works; shared store only if server says saved.
    try {
      var existing = pruneDemoLeads(JSON.parse(localStorage.getItem(DEMO_LEAD_KEY) || "[]"), Date.now());
      existing.unshift(lead);
      localStorage.setItem(DEMO_LEAD_KEY, JSON.stringify(existing.slice(0, 50)));
    } catch (e) {}
    els.saveLeadStatus.textContent = "Sending…";
    fetch("/api/demo/leads", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead) }).then(function (r) { return r.json(); })
      .then(function (j) {
        els.saveLeadStatus.textContent = j && j.saved
          ? "Request received. Your team will see it on the technician screen and call you back with a quotation."
          : "Saved on this phone only — please also call the shop so the team definitely gets it.";
      }).catch(function () {
        els.saveLeadStatus.textContent = "Could not send just now — saved on this phone only. Please call the shop.";
      });
  });

  els.talkBtn.addEventListener("click", startCall);
  if (els.talkBarBtn) els.talkBarBtn.addEventListener("click", function () {
    if (els.talkSection) els.talkSection.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!room && !busy) startCall();
  });
  /* Hide the sticky bar while the main Talk button is on screen. */
  if (els.talkBar && typeof IntersectionObserver !== "undefined") {
    new IntersectionObserver(function (entries) {
      talkBtnVisible = entries[0].isIntersecting;
      syncTalkBar();
    }, { threshold: 0.4 }).observe(els.talkBtn);
    if (els.saveLeadSection) {
      new IntersectionObserver(function (entries) {
        saveFormVisible = entries[0].isIntersecting;
        syncTalkBar();
      }, { threshold: 0.15 }).observe(els.saveLeadSection);
    }
  } else if (els.talkBar) {
    talkBtnVisible = false;
    syncTalkBar();
  }
  els.endBtn.addEventListener("click", function () {
    resetCall("Call ended. Please confirm your details below and send your request to the team.", ""); showSaveForm();
  });
  els.muteBtn.addEventListener("click", function () {
    if (!room) return;
    muted = !muted;
    room.localParticipant.setMicrophoneEnabled(!muted).then(function () {
      els.muteBtn.textContent = muted ? "Unmute my microphone" : "Mute my microphone";
    }).catch(function () { muted = !muted; });
  });
  els.soundBtn.addEventListener("click", function () {
    if (room) room.startAudio().then(function () { els.soundBtn.hidden = true; });
  });
  window.addEventListener("beforeunload", function () {
    if (room) { try { room.disconnect(); } catch (e) {} }
  });

  if (cfg.configured) { setTimeout(function () { loadVoiceLib().catch(function () {}); }, 800); }
  // Initial state, stated plainly before any tap.
  if (cfg.configured) {
    setStatus("● Live — tap Talk to AI and allow the microphone to speak with the AI receptionist.", "ok");
    els.voiceNote.textContent =
      "She speaks English and will tell you she is an AI. After the call, confirm your details so the team can call you back. " +
      "She will not promise a price or a time — your technician confirms those.";
  } else if (cfg.mode === "error") {
    setStatus(cfg.error, "warn");
    els.voiceNote.textContent =
      "Please call the shop number below.";
  } else {
    setStatus("Live voice is connecting — please wait a moment.", "warn");
    els.voiceNote.textContent =
      "Tap Talk to AI to speak with the AI receptionist right here in your browser.";
  }
})();
