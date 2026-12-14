'use strict';
// Deploy identity: which exact commit is live. Vercel injects
// VERCEL_GIT_COMMIT_SHA per deployment; DEPLOY_SHA overrides for other hosts.
// No secrets, no config values — safe public.
const H=require('./_hosted.js');
module.exports = (req, res) => {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.status(200).json({ ok: true, service: 'famous-auto-glass',
    deploy_sha: process.env.DEPLOY_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null,
    env: process.env.VERCEL_ENV || process.env.APP_MODE || 'local', login_configured: H.loginConfigured(), hosted_store: !!H.storeEnv(), hosted_api: !!process.env.HOSTED_API_TOKEN, alert_channel: !!process.env.ALERT_WEBHOOK_URL });
};
