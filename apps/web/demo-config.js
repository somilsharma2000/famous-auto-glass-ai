/* Client demo config. No secrets here — the endpoint below is our own
 * serverless function; it returns a short-lived voice session or an
 * honest "not switched on yet" until server env is set. */
window.FAG_DEMO_CONFIG = {
  tokenEndpoint: "/api/demo/token"
};
