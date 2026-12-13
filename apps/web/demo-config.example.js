/* Copy to demo-config.js to switch live voice ON for the demo page.
 *
 * Pick ONE option. NEVER put the LiveKit API key/secret here — anything
 * in this file is visible to anyone who opens the page.
 *
 * Option A (demo only): LiveKit Cloud development token server.
 *   In the LiveKit Cloud project (famous-auto-glass), enable the
 *   development token server / sandbox and copy its ID.
 *   Anyone with the demo link can then start a demo call, so disable
 *   or rotate it after the client demo. Not for production.
 *
 * Option B (proper): our own token endpoint.
 *   POST { room_name, participant_name } ->
 *   { serverUrl: "wss://<project>.livekit.cloud", participantToken: "<jwt>" }
 *   The endpoint signs the token server-side with LIVEKIT_API_KEY/SECRET
 *   (env only) and must dispatch the agent if a named agent is used.
 *   The current agent.py worker uses automatic dispatch (no agent name),
 *   so a running worker joins new rooms by itself.
 *
 * With no demo-config.js at all, the page honestly shows
 * "Live voice is not switched on yet" and the sample call/request.
 */
window.FAG_DEMO_CONFIG = {
  // sandboxId: "paste-development-token-server-id-here",
  // tokenEndpoint: "https://your-api.example.com/livekit/token",
  // livekitUrl: "wss://your-project.livekit.cloud" // only if endpoint returns token only
};
