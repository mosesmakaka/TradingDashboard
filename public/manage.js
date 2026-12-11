/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/manage.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

(() => {
  const keys = document.getElementById("keys");
  const inviteButton = document.getElementById("inviteButton");
  const inviteLink = document.getElementById("inviteLink");
  const accountInviteForm = document.getElementById("accountInviteForm");
  const claimEmailForm = document.getElementById("claimEmailForm");
  const message = document.getElementById("message");

  async function api(path, body) {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store"
    });
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("The account service is unavailable. Check your connection and try again.");
    }
    const data = await response.json();
    if (!response.ok) { throw new Error(data.error || "The request failed."); }
    return data;
  }

  async function refresh() {
    const data = await api("/auth/credentials");
    accountInviteForm.hidden = !data.emailAvailable;
    claimEmailForm.hidden = !data.emailAvailable;
    keys.replaceChildren();
    if (!data.credentials.length) {
      keys.textContent = "No passkeys are registered.";
      return;
    }
    const list = document.createElement("ul");
    data.credentials.forEach((credential) => {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = credential.label + " · added " + new Date(credential.createdAt).toLocaleString();
      item.appendChild(label);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger";
      remove.textContent = "Revoke";
      remove.disabled = data.credentials.length <= 1;
      remove.setAttribute("aria-label", "Revoke " + credential.label);
      remove.addEventListener("click", async () => {
        if (!window.confirm("Revoke this passkey? It will no longer be able to sign in.")) { return; }
        try {
          await api("/auth/credentials/revoke", { id: credential.id });
          await refresh();
          message.textContent = "Passkey revoked.";
        } catch (error) { message.textContent = error.message; }
      });
      item.appendChild(remove);
      list.appendChild(item);
    });
    keys.appendChild(list);
    inviteButton.disabled = data.credentials.length >= 2;
    if (inviteButton.disabled) { message.textContent = "Two passkeys are registered. Revoke one before inviting another."; }
  }

  inviteButton.addEventListener("click", async () => {
    inviteButton.disabled = true;
    message.textContent = "";
    try {
      const data = await api("/auth/invites", {});
      inviteLink.value = window.location.origin + "/login#invite=" + encodeURIComponent(data.token);
      document.getElementById("inviteHint").hidden = false;
      inviteLink.hidden = false;
      inviteLink.focus();
      inviteLink.select();
      try { await navigator.clipboard.writeText(inviteLink.value); message.textContent = "Invitation link copied. Send it privately; it expires in 24 hours."; }
      catch (_) { message.textContent = "Copy the selected invitation link and send it privately. It expires in 24 hours."; }
    } catch (error) {
      message.textContent = error.message;
    } finally {
      inviteButton.disabled = false;
      refresh().catch((error) => { message.textContent = error.message; });
    }
  });

  accountInviteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = accountInviteForm.querySelector("button");
    button.disabled = true;
    message.textContent = "";
    try {
      await api("/auth/invites/email", { email: document.getElementById("accountInviteEmail").value.trim() });
      message.textContent = "If email delivery is configured, an account invitation will arrive at that address.";
      accountInviteForm.reset();
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  });

  claimEmailForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = claimEmailForm.querySelector("button");
    button.disabled = true;
    message.textContent = "";
    try {
      await api("/auth/email/claim", { email: document.getElementById("claimEmail").value.trim() });
      message.textContent = "If email delivery is configured, a verification link will arrive at that address.";
      claimEmailForm.reset();
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  });

  document.getElementById("logoutButton").addEventListener("click", async () => {
    try { await api("/auth/logout", {}); window.location.assign("/login"); }
    catch (error) { message.textContent = error.message; }
  });

  refresh().catch((error) => { message.textContent = error.message; });
})();
