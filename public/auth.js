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
  const enrollmentForm = $("enrollmentForm");
  const loginForm = $("loginForm");
  const signupForm = $("signupForm");
  const recoveryForm = $("recoveryForm");
  const message = $("message");
  let passkeyInvite = "";
  let enrollmentToken = "";
  let recoveryToken = "";
  let accountInvite = "";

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
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("The sign-in service is unavailable. Check your connection and try again.");
    }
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
    if (typeof credential.toJSON === "function") { return credential.toJSON(); }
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

  async function register(payload, label) {
    const start = await api("/auth/register/options", payload);
    const credential = await navigator.credentials.create({ publicKey: creationOptions(start.options) });
    if (!credential) { throw new Error("Passkey registration was cancelled."); }
    await api("/auth/register/verify", {
      attemptId: start.attemptId,
      label: label || "Passkey",
      response: credentialJSON(credential, true)
    });
    window.location.assign("/");
  }

  async function signIn(account) {
    const start = await api("/auth/login/options", account);
    const credential = await navigator.credentials.get({ publicKey: requestOptions(start.options) });
    if (!credential) { throw new Error("Passkey sign-in was cancelled."); }
    await api("/auth/login/verify", { attemptId: start.attemptId, response: credentialJSON(credential, false) });
    window.location.assign("/");
  }

  function showEnrollment() {
    $("formTitle").textContent = "Create a passkey";
    enrollmentForm.hidden = false;
    $("intro").textContent = "Your email is verified. Create a passkey to finish setting up your account.";
  }

  async function initialize() {
    if (!window.isSecureContext || !navigator.credentials || !navigator.credentials.create || !navigator.credentials.get) {
      $("intro").textContent = "Passkeys need a supported browser and a secure HTTPS connection.";
      return;
    }
    try {
      $("retryStatus").hidden = true;
      const status = await api("/auth/status");
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      passkeyInvite = fragment.get("invite") || "";
      accountInvite = fragment.get("account-invite") || "";
      const verifyToken = fragment.get("verify") || "";
      recoveryToken = fragment.get("recover") || "";
      const claimToken = fragment.get("claim") || "";

      if (verifyToken) {
        const result = await api("/auth/signup/verify", { token: verifyToken });
        enrollmentToken = result.enrollmentToken;
        showEnrollment();
      } else if (accountInvite) {
        const result = await api("/auth/invites/accept", { token: accountInvite });
        enrollmentToken = result.enrollmentToken;
        showEnrollment();
      } else if (recoveryToken) {
        const result = await api("/auth/recovery/verify", { token: recoveryToken });
        recoveryToken = result.enrollmentToken;
        showEnrollment();
        $("intro").textContent = "Your recovery link is verified. Register a replacement passkey to restore account access.";
      } else if (claimToken) {
        await api("/auth/email/claim/verify", { token: claimToken });
        $("intro").textContent = "Your account email has been verified. You can sign in with your passkey.";
        loginForm.hidden = false;
        message.textContent = "Email address confirmed.";
      } else if (passkeyInvite) {
        $("intro").textContent = "You have a one-time invitation to add a passkey to this account.";
        $("formTitle").textContent = "Add a passkey";
        inviteForm.hidden = false;
      } else if (!status.hasCredentials && status.setupAvailable) {
        $("intro").textContent = "Create the original owner's passkey using the one-time setup token from the hosting settings.";
        $("formTitle").textContent = "Set up owner access";
        setupForm.hidden = false;
      } else {
        $("intro").textContent = "Choose the passkey saved on your device or in your password manager.";
        loginForm.hidden = false;
      }
      if (window.location.hash) { window.history.replaceState(null, "", window.location.pathname); }
      $("accountSpecific").hidden = loginForm.hidden;
      if (status.emailAvailable && !verifyToken && !accountInvite && !recoveryToken && !claimToken && !passkeyInvite) {
        $("emailActions").hidden = false;
        signupForm.hidden = false;
        recoveryForm.hidden = false;
      }
    } catch (error) {
      $("intro").textContent = error.message;
      $("retryStatus").hidden = false;
    }
  }

  $("retryStatus").addEventListener("click", initialize);

  function passkeyMessage(error) {
    if (error.name === "NotAllowedError") {
      return "No passkey was selected. Try again, choose a nearby device, or use account-specific sign-in for an older key.";
    }
    if (error.name === "InvalidStateError") { return "This device already has a passkey for the account. Use it to sign in."; }
    if (error.name === "SecurityError") { return "Open the original Ziidi Assist website in your browser to use its passkey."; }
    return error.message;
  }

  setupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    try { await register({ setupToken: $("setupToken").value }, "Owner passkey"); }
    catch (error) { message.textContent = passkeyMessage(error); setBusy(false); }
  });

  inviteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    try { await register({ inviteToken: passkeyInvite }, $("passkeyLabel").value.trim() || "Passkey"); }
    catch (error) { message.textContent = passkeyMessage(error); setBusy(false); }
  });

  enrollmentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    const payload = recoveryToken ? { recoveryToken } : { enrollmentToken };
    try { await register(payload, $("enrollmentLabel").value.trim() || "Passkey"); }
    catch (error) { message.textContent = passkeyMessage(error); setBusy(false); }
  });

  async function submitSignIn(event) {
    event.preventDefault();
    const account = event.currentTarget === loginForm ? { discoverable: true } : { email: $("loginEmail").value.trim() };
    setBusy(true);
    message.textContent = "Waiting for your passkey…";
    try { await signIn(account); }
    catch (error) { message.textContent = passkeyMessage(error); setBusy(false); }
  }

  loginForm.addEventListener("submit", submitSignIn);
  $("targetedForm").addEventListener("submit", submitSignIn);

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    try {
      await api("/auth/signup", { displayName: $("signupName").value.trim(), email: $("signupEmail").value.trim() });
      message.textContent = "If this address can be used to create an account, verification instructions will arrive shortly.";
    } catch (error) { message.textContent = error.message; }
    finally { setBusy(false); }
  });

  recoveryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    message.textContent = "";
    try {
      await api("/auth/recovery/request", { email: $("recoveryEmail").value.trim() });
      message.textContent = "If the account exists, a recovery link will arrive shortly.";
    } catch (error) { message.textContent = error.message; }
    finally { setBusy(false); }
  });

  initialize();
})();
