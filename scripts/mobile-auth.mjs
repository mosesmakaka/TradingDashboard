/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/mobile-auth.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
// The system browser verifies the passkey on the Worker's HTTPS origin.
// Only a short-lived code crosses the callback boundary.
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const mobileSessionLifetime = 30 * 24 * 60 * 60 * 1000;
const callback = "com.ziidiassist.portfolio://auth/finish";
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in to Ziidi Assist</title><style>html{color-scheme:light dark;font:110% system-ui}main{max-width:25rem;margin:15vh auto;padding:1rem}button,input{font:inherit;padding:.7rem}button{width:100%;margin:1rem 0}</style>
<main><h1>Sign in to Ziidi Assist</h1><p>Use your dashboard passkey to open your portfolio on this iPhone.</p>
<form><button>Continue securely</button><details><summary>Choose a different account</summary>
<label>Account email <input type="email" autocomplete="email"></label><p>Leave blank for the original owner account.</p></details></form>
<p role="status"></p></main><script src="/auth/mobile/client.js"></script></html>`;

const clientScript = `(() => {
  const form = document.querySelector("form");
  const button = form.querySelector("button");
  const status = document.querySelector('[role="status"]');
  async function post(path, data) {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Sign-in failed. Try again.");
    return result;
  }
  form.onsubmit = async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = "";
    try {
      const query = new URLSearchParams(location.search);
      const handoff = { challenge: query.get("challenge"), state: query.get("state") };
      const useAnotherAccount = form.querySelector("details").open;
      const existing = useAnotherAccount ? null : await fetch("/auth/mobile/code", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(handoff)
      });
      if (existing?.ok) {
        location.assign((await existing.json()).callback);
        return;
      }
      if (existing && existing.status !== 401) throw new Error("Could not check sign-in. Try again.");
      const account = useAnotherAccount && form.querySelector("input").value.trim() ? { email: form.querySelector("input").value.trim() } : { discoverable: true };
      const start = await post("/auth/login/options", account);
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(start.options);
      const credential = await navigator.credentials.get({ publicKey });
      await post("/auth/login/verify", { attemptId: start.attemptId, response: credential.toJSON() });
      const result = await post("/auth/mobile/code", handoff);
      location.assign(result.callback);
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
})();`;

export async function mobileAuth(request, env, url, { db, json, token, digest, session, bodyJson, createSession }) {
  const path = url.pathname;
  if (request.method === "GET" && path === "/auth/mobile/client.js") {
    return new Response(clientScript, { headers: { "content-type": "application/javascript" } });
  }
  if (request.method === "GET" && path === "/auth/mobile/authorize") {
    if (![url.searchParams.get("challenge"), url.searchParams.get("state")].every(v => tokenPattern.test(v))) {
      return json(400, { error: "Restart sign-in from the app." });
    }
    return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (request.method !== "POST" || request.headers.get("origin") !== url.origin) return json(403, { error: "Invalid request origin." });
  const body = await bodyJson(request, 2048);
  if (path === "/auth/mobile/code" && tokenPattern.test(body?.challenge) && tokenPattern.test(body?.state)) {
    const current = await session(env, request);
    if (!current) return json(401, { error: "Sign in again." });
    const code = token();
    await db(env, "INSERT INTO challenges (id,kind,challenge,expires_at,origin,rp_id,purpose,invite_hash,user_id) VALUES (?,?,?,?,?,?,?,?,?)",
      await digest(code), "mobile", body.challenge, Date.now() + 60000, url.origin, url.hostname, "exchange", current.credentialId, current.userId).run();
    return json(200, { callback: callback + "?code=" + code + "&state=" + body.state });
  }
  if (path === "/auth/mobile/exchange" && tokenPattern.test(body?.code) && tokenPattern.test(body?.verifier)) {
    const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.verifier))).toString("base64url");
    const grant = await db(env, `DELETE FROM challenges WHERE id=? AND kind='mobile' AND origin=? AND expires_at>? AND challenge=?
      AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id
        WHERE u.status='active' AND c.id=challenges.invite_hash AND u.id=challenges.user_id) RETURNING user_id,invite_hash`,
      await digest(body.code), url.origin, Date.now(), challenge).first();
    if (!grant) return json(401, { error: "Sign-in expired. Try again." });
    return json(200, { ok: true }, { "set-cookie": await createSession(env, request, grant.user_id, grant.invite_hash, mobileSessionLifetime) });
  }
  return json(400, { error: "Invalid mobile sign-in request." });
}
