/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/auth.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const setupForm = $("setupForm");
  const inviteForm = $("inviteForm");
  const loginButton = $("loginButton");
  const message = $("message");
  let inviteToken = "";

  function setBusy(busy) {
    document.querySelectorAll("button, input").forEach((element) => { element.disabled = busy; });
  }

  async function api(path, body) {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store"
    });
    const data = await response.json();
    if (!response.ok) { throw new Error(data.error || "The request failed."); }
    return data;
  }

  function decode(value) {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
    return Uint8Array.from(bytes, (char) => char.charCodeAt(0));
  }

  function encode(buffer) {
    let binary = "";
    new Uint8Array(buffer).forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function credentialJSON(credential, registration) {
    const response = credential.response;
    const json = {
      id: credential.id,
      rawId: encode(credential.rawId),
      type: credential.type,
      clientExtensionResults: credential.getClientExtensionResults()
    };
    if (credential.authenticatorAttachment) { json.authenticatorAttachment = credential.authenticatorAttachment; }
    if (registration) {
      json.response = {
        clientDataJSON: encode(response.clientDataJSON),
        attestationObject: encode(response.attestationObject),
        transports: response.getTransports ? response.getTransports() : []
      };
    } else {
      json.response = {
        clientDataJSON: encode(response.clientDataJSON),
        authenticatorData: encode(response.authenticatorData),
        signature: encode(response.signature)
      };
      if (response.userHandle) { json.response.userHandle = encode(response.userHandle); }
    }
    return json;
  }

  function creationOptions(options) {
    return Object.assign({}, options, {
      challenge: decode(options.challenge),
      user: Object.assign({}, options.user, { id: decode(options.user.id) }),
      excludeCredentials: (options.excludeCredentials || []).map((item) => Object.assign({}, item, { id: decode(item.id) }))
    });
  }

  function requestOptions(options) {
    return Object.assign({}, options, {
      challenge: decode(options.challenge),
      allowCredentials: (options.allowCredentials || []).map((item) => Object.assign({}, item, { id: decode(item.id) }))
    });
  }

  async function register(token, label) {
    const start = await api("/auth/register/options", { setupToken: token || undefined, inviteToken: token ? undefined : inviteToken });
    const credential = await navigator.credentials.create({ publicKey: creationOptions(start.options) });
    if (!credential) { throw new Error("Passkey registration was cancelled."); }
    await api("/auth/register/verify", {
      attemptId: start.attemptId,
      label: label || "Admin device",
      response: credentialJSON(credential, true)
    });
    window.location.assign("/");
  }

  async function signIn() {
    const start = await api("/auth/login/options", {});
    const credential = await navigator.credentials.get({ publicKey: requestOptions(start.options) });
    if (!credential) { throw new Error("Passkey sign-in was cancelled."); }
    await api("/auth/login/verify", { attemptId: start.attemptId, response: credentialJSON(credential, false) });
    window.location.assign("/");
  }

  async function initialize() {
    if (!window.isSecureContext || !navigator.credentials || !navigator.credentials.create || !navigator.credentials.get) {
      $("intro").textContent = "Passkeys need a supported browser and a secure HTTPS connection.";
      return;
    }
    try {
      const status = await api("/auth/status");
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      inviteToken = fragment.get("invite") || "";
      if (inviteToken) {
        $("intro").textContent = "You have a one-time invitation to add a passkey to the admin account.";
        inviteForm.hidden = false;
      } else if (!status.hasCredentials && status.setupAvailable) {
        $("intro").textContent = "Create the first passkey for the admin account using the one-time setup token from the hosting settings.";
        setupForm.hidden = false;
      } else if (status.hasCredentials) {
        $("intro").textContent = "Sign in to the single admin account with one of its registered passkeys.";
        loginButton.hidden = false;
      } else {
        $("intro").textContent = "Secure setup is not configured. Ask the site owner to configure the hosting secret.";
      }
    } catch (error) {
      $("intro").textContent = error.message;
    }
  }

  setupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    try { await register($("setupToken").value, "Admin device"); }
    catch (error) { message.textContent = error.message; setBusy(false); }
  });

  inviteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    try { await register("", $("passkeyLabel").value.trim() || "Affiliate device"); }
    catch (error) { message.textContent = error.message; setBusy(false); }
  });

  loginButton.addEventListener("click", async () => {
    setBusy(true);
    message.textContent = "";
    try { await signIn(); }
    catch (error) { message.textContent = error.message; setBusy(false); }
  });

  initialize();
})();
