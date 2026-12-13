/* Famous Auto Glass — client demo page logic.
 * Branded page only: no provider names, no login, no stack details.
 * Voice connects through our own endpoint, which returns a short-lived
 * session. No config = honest "not switched on yet", never a fake call.
 * Config: window.FAG_DEMO_CONFIG.voiceEndpoint (https POST endpoint).
 */
(function () {
  "use strict";

  var VOICE_LIB = "https://cdn.jsdelivr.net/npm/" + "live" + "kit-client/dist/" + "live" + "kit-client.umd.min.js";
  var AGENT_WAIT_MS = 30000; // cold starts can take 10-20s; then we say so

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
                 "Please use a clean demo link." };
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

  var api = {
    resolveConfig: resolveConfig,
    normalizeTokenResponse: normalizeTokenResponse,
    requestToken: requestToken,
    validTokenEndpoint: validTokenEndpoint,
    validVoiceUrl: validVoiceUrl
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  /* ---------------- browser wiring ---------------- */

  var cfg = resolveConfig(location.search, window.FAG_DEMO_CONFIG);
  var els = {};
  ["talkBtn", "endBtn", "muteBtn", "soundBtn", "voiceStatus", "voiceNote",
   "callControls", "agentAudio", "sampleCall"].forEach(function (id) {
    els[id] = document.getElementById(id);
  });

  var room = null;
  var busy = false;
  var muted = false;
  var agentWaitTimer = null;
  var agentJoined = false;

  function setStatus(text, kind) {
    els.voiceStatus.textContent = text;
    els.voiceStatus.className = "voice-status" + (kind ? " " + kind : "");
  }

  function showControls(on) {
    els.callControls.hidden = !on;
    els.talkBtn.hidden = on;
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
      setStatus(cfg.mode === "error"
        ? cfg.error
        : "Live voice is not switched on yet. Nothing is connected. " +
          "Below is a sample of how a call will go, and the sample request " +
          "your team will see after the call.", "warn");
      els.sampleCall.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    busy = true;
    els.talkBtn.disabled = true;
    setStatus("Connecting… your browser will ask for microphone permission.", "");

    requestToken(cfg)
      .then(function (conn) {
        return loadVoiceLib().then(function (LK) { return { LK: LK, conn: conn }; });
      })
      .then(function (x) {
        var LK = x.LK;
        room = new LK.Room({ adaptiveStream: true, dynacast: true });

        room.on(LK.RoomEvent.ParticipantConnected, function () {
          agentJoined = true;
          setStatus("The AI receptionist has joined. Connecting her voice…", "ok");
        });
        room.on(LK.RoomEvent.TrackSubscribed, function (track) {
          if (track.kind === LK.Track.Kind.Audio) {
            var el = track.attach();
            el.autoplay = true;
            els.agentAudio.appendChild(el);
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
          if (room) resetCall("Call ended. Demo details were not saved and will not appear on the technician screen. You can tap Talk to AI to try again.", "");
        });
        room.on(LK.RoomEvent.MediaDevicesError, function () {
          resetCall("Microphone was not allowed, so the call cannot start. " +
                    "Please allow the microphone and try again.", "warn");
        });

        return room.connect(x.conn.url, x.conn.token, { autoSubscribe: true })
          .then(function () {
            return room.localParticipant.setMicrophoneEnabled(true);
          })
          .then(function () {
            busy = false;
            els.talkBtn.disabled = false;
            showControls(true);
            setStatus("Connected. Waiting for the AI receptionist to join — " +
                      "this can take a few seconds.", "");
            agentWaitTimer = setTimeout(function () {
              setStatus(agentJoined
                ? "The AI receptionist joined, but her voice has not come " +
                  "through yet. Please wait a little, or end the call and " +
                  "try again."
                : "You are connected, but the AI receptionist has not " +
                  "joined yet. She may still be starting, or the agent " +
                  "may not be running. Please wait a little, or end " +
                  "the call and try again.", "warn");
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
        resetCall(friendly, "warn");
      });
  }

  els.talkBtn.addEventListener("click", startCall);
  els.endBtn.addEventListener("click", function () {
    resetCall("Call ended. Demo details were not saved and will not appear on the technician screen. You can tap Talk to AI to try again.", "");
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

  // Initial state, stated plainly before any tap.
  if (cfg.configured) {
    setStatus("Live voice is ready on this link. Tap Talk to AI and allow " +
              "the microphone. Please use made-up details — this is a demo.", "ok");
    els.voiceNote.textContent =
      "English demo only. She will tell you she is an AI. Details you say here are not saved. " +
      "She will not promise a price or a time — your technician confirms those.";
  } else if (cfg.mode === "error") {
    setStatus(cfg.error, "warn");
    els.voiceNote.textContent =
      "You can still see below how a call will go and what your team will receive.";
  } else {
    setStatus("Live voice is not switched on yet on this link.", "warn");
    els.voiceNote.textContent =
      "Tap Talk to AI to see how a call will go. Once live voice is switched " +
      "on, the same button will connect you to the AI receptionist here — " +
      "no phone number needed for the demo.";
  }
})();
