(function initProxyPopup() {
  "use strict";

  const t = ProxyShared.message;
  const CONFIRM_TIMEOUT_MS = 4_000;
  const $ = (id) => document.getElementById(id);
  const toggle = $("proxyToggle");
  const input = $("proxyInput");
  const forgetButton = $("forgetButton");
  const clearButton = $("clearButton");
  const switchButton = $("switchButton");
  const revealButton = $("revealButton");
  const copyButton = $("copyButton");
  const { MASK } = ProxyShared;
  const select = $("profileSelect");
  let profiles = [];
  let savedLabel = "";
  let canRestoreLogin = false;
  let choosingRemoval = false;
  let masked = null;
  let visible = false;
  let copyTimer;
  let activeHost = "";
  let busy = false;
  let accepted = false;
  let initialized = false;
  let activeState = false;
  let savedInput = "";
  let confirmTimer = null;

  function tooltip(button, key) {
    button.title = t(key);
    button.ariaLabel = button.title;
  }

  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const key of [
    "subtitle",
    "toggleCommand",
    "before",
    "policy",
    "storage",
    "agree",
    "proxyLabel",
    "formats",
    "saveNotice",
    "restoreLogin",
    "forgetSelected",
    "forgetAll",
    "cancelForget",
    "httpNotice",
  ]) {
    $(key).textContent = t(key);
  }
  $("acceptButton").textContent = t("accept");
  $("switchLabel").title = t("toggleCommand");
  $("incognitoNotice").textContent = t("privateNotice");
  switchButton.textContent = t("switchProxy");
  tooltip(select, "savedProxies");
  tooltip(clearButton, "clear");
  tooltip(copyButton, "copy");
  resetForget();

  // The mask is display-only. Never substitute saved credentials into a changed address.
  function draftValue() {
    return masked && input.value === masked.display ? masked.raw : input.value;
  }

  function displayDraft(raw, show = !raw) {
    visible = show;
    masked = null;
    let text = raw;
    let type = show ? "text" : "password";
    if (raw && !show) {
      try {
        const proxy = ProxyShared.parseProxyInput(raw);
        type = "text";
        if (proxy.username) {
          const login = proxy.password ? encodeURIComponent(proxy.username) + ":" + MASK : MASK;
          text = proxy.scheme + "://" + login + "@" + proxy.host + ":" + proxy.port;
          masked = { display: text, raw };
        } else {
          visible = true;
        }
      } catch {
        // Keep incomplete drafts hidden until explicitly revealed.
      }
    }
    input.type = type;
    input.value = text;
    revealButton.className = "tool clear-button" + (visible ? " revealed" : "");
    tooltip(revealButton, visible ? "hide" : "show");
  }

  revealButton.addEventListener("click", () => {
    if (!busy) displayDraft(draftValue(), !visible);
  });

  function resetCopy() {
    clearTimeout(copyTimer);
    copyButton.className = "tool copy";
    tooltip(copyButton, "copy");
  }

  copyButton.addEventListener("click", async () => {
    if (!activeHost || busy) return;
    try {
      await navigator.clipboard.writeText(activeHost);
      resetCopy();
      copyButton.className = "tool copy copied";
      tooltip(copyButton, "copied");
      copyTimer = setTimeout(resetCopy, 1500);
    } catch {
      showError(t("copyFail"));
    }
  });

  function send(command, payload = {}) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ command, ...payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (!response || !response.ok) {
          const error = new Error((response && response.error) || t("generic"));
          if (response && response.status) {
            error.status = response.status;
          }
          reject(error);
        } else {
          resolve(response.status);
        }
      });
    });
  }

  function showError(message) {
    $("errorMessage").textContent = message || "";
    $("errorMessage").hidden = !message;
  }

  function parsedDraft(text) {
    try {
      return ProxyShared.parseProxyInput(text);
    } catch {
      return null;
    }
  }

  function syncInputActions() {
    const hasText = Boolean(input.value);
    if (!hasText) displayDraft("");
    clearButton.hidden = !hasText || busy;

    const raw = draftValue();
    const proxy = hasText && parsedDraft(raw);
    const draft = proxy ? ProxyShared.formatProxyString(proxy) : raw.trim();
    const same = draft === savedInput;
    revealButton.hidden = !hasText || busy || Boolean(proxy && !proxy.username);
    input.className = clearButton.hidden ? "" : revealButton.hidden ? "has-clear" : "has-login";
    $("saveNotice").hidden = !proxy?.username || same;
    $("httpNotice").hidden = !proxy?.username || proxy.scheme !== "http";
    $("formatHint").hidden = Boolean(proxy);
    select.hidden = !profiles.length || (profiles.length === 1 && same);
    select.value = same ? profiles[0] || "" : "";
    $("footerLinks").hidden = !savedLabel || !same;
    $("restoreLogin").hidden = !canRestoreLogin || !same;
    $("restoreLogin").disabled = busy;
    switchButton.hidden = !accepted || !activeState || !draft || same;
    switchButton.disabled = busy;
  }

  function syncProfiles(status) {
    const ids = status.profiles;
    savedLabel = status.label;
    canRestoreLogin = status.canRestoreLogin;
    if (ids.length === profiles.length && ids.every((id, i) => profiles[i] === id)) return;
    resetForget();
    profiles = ids;
    const addresses = ids.map((id) => new URL(id));
    const hosts = new Set();
    const repeated = new Set();
    for (const { hostname } of addresses) {
      if (hosts.has(hostname)) repeated.add(hostname);
      hosts.add(hostname);
    }
    const options = ids.map((id, i) => {
      const { hostname } = addresses[i];
      return new Option(repeated.has(hostname) ? id : hostname, id);
    });
    select.replaceChildren(...options, new Option(t("newProxy"), ""));
  }

  function syncControls() {
    $("switchLabel").hidden = !accepted;
    input.readOnly = busy;
    copyButton.disabled = busy;
    toggle.disabled = busy || !accepted;
    $("acceptButton").disabled = busy || !$("disclaimerCheckbox").checked;
    forgetButton.disabled = busy;
    select.disabled = busy;
    syncInputActions();
  }

  function render(status, command = "") {
    const wasSaved = draftValue() === savedInput && Boolean(savedInput);
    accepted = status.accepted;
    activeState = status.active;
    const changed = savedInput !== (status.input || "");
    savedInput = status.input || "";
    syncProfiles(status);

    $("disclaimerSection").hidden = accepted;
    $("mainSection").hidden = !accepted;
    toggle.checked = status.active;

    const problem = ["blocked", "unreachable"].includes(status.health);
    const pending = status.active && ["pending", "suspect"].includes(status.health);
    const tone =
      problem || (!status.active && status.error) ? "error" : pending ? "pending" : status.active ? "on" : "off";
    $("statusCard").className = "status-line status-" + tone;
    $("statusDot").className = "dot dot-" + tone;
    const label = status.active ? t(problem ? "problem" : pending ? "pending" : "on") + " · " + status.label : t("off");
    activeHost = status.active && status.label ? new URL(status.label).hostname : "";
    copyButton.hidden = !activeHost;
    resetCopy();
    $("statusText").textContent = label;
    $("statusText").title = status.active ? status.label : "";
    showError(status.error);

    $("incognitoNotice").hidden = !status.incognitoNotice;
    if (status.shortcut && !choosingRemoval) {
      $("shortcutHint").textContent = status.shortcut;
      $("shortcutHint").title = t("shortcut");
      $("shortcutHint").hidden = false;
    } else {
      $("shortcutHint").hidden = true;
    }

    // Never overwrite what the user is typing; fill the field on open and after a successful connect.
    const replaceDraft = ["connect", "forget", "forgetSelected", "selectProxy", "restoreLogin"].includes(command);
    if (!initialized || replaceDraft || (wasSaved && changed)) {
      displayDraft(savedInput, !savedInput || (command === "connect" && visible));
      initialized = true;
    }
    syncControls();
  }

  async function run(command, payload) {
    if (busy) {
      return;
    }
    busy = true;
    resetForget();
    const oldStatus = $("statusText").textContent;
    const oldDot = $("statusDot").className;
    $("statusDot").className = "dot dot-busy";
    $("statusText").textContent = t("busy");
    syncControls();
    try {
      const status = await send(command, payload);
      render(status, command);
    } catch (error) {
      if (error.status) {
        render(error.status);
      } else {
        toggle.checked = activeState;
        $("statusText").textContent = oldStatus;
        $("statusDot").className = oldDot;
      }
      showError(error.message);
    } finally {
      busy = false;
      // The switch stays locked until the disclaimer is accepted.
      syncControls();
    }
  }

  function resetForget() {
    clearTimeout(confirmTimer);
    confirmTimer = null;
    choosingRemoval = false;
    forgetButton.hidden = false;
    $("forgetSelected").hidden = true;
    $("forgetAll").hidden = true;
    $("cancelForget").hidden = true;
    $("shortcutHint").hidden = !$("shortcutHint").textContent;
    forgetButton.textContent = t("forget");
    forgetButton.className = "link-button";
  }

  $("versionLabel").textContent = t("version") + " " + chrome.runtime.getManifest().version;

  $("disclaimerCheckbox").addEventListener("change", syncControls);
  $("acceptButton").addEventListener("click", () => run("acceptDisclaimer"));

  function applyToggle() {
    showError("");
    if (toggle.checked) run("connect", { input: draftValue() });
    else run("disconnect");
  }

  select.addEventListener("change", () => {
    if (busy) return;
    if (!select.value) clearDraft();
    else run("selectProxy", { id: select.value });
  });
  toggle.addEventListener("change", applyToggle);
  input.addEventListener("paste", (event) => {
    const value = event.clipboardData?.getData("text/plain")?.trim();
    if (!value || busy) return;
    if (/[\r\n\t]/.test(value)) {
      event.preventDefault();
      showError(t("oneLine"));
      return;
    }
    if (
      masked ||
      !input.value ||
      parsedDraft(value) ||
      (input.selectionStart === 0 && input.selectionEnd === input.value.length)
    ) {
      event.preventDefault();
      resetForget();
      displayDraft(value, true);
      showError("");
      syncInputActions();
    }
  });

  input.addEventListener("beforeinput", (event) => {
    if (!masked) return;
    if (input.selectionStart === 0 && input.selectionEnd === input.value.length) {
      masked = null;
      visible = true;
      input.type = "text";
    } else {
      event.preventDefault();
      showError(t("editMasked"));
    }
  });
  input.addEventListener("blur", () => {
    if (!visible && !masked && input.value) displayDraft(input.value);
  });
  input.addEventListener("input", () => {
    masked = null;
    resetForget();
    if (!visible) input.type = "password";
    showError("");
    syncInputActions();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !toggle.disabled) {
      event.preventDefault();
      toggle.checked = true;
      applyToggle();
    }
  });

  function clearDraft() {
    if (busy) {
      return;
    }
    resetForget();
    displayDraft("");
    showError("");
    syncInputActions();
    input.focus();
  }
  clearButton.addEventListener("click", clearDraft);

  switchButton.addEventListener("click", () => {
    if (busy) {
      return;
    }
    showError("");
    run("connect", { input: draftValue() });
  });

  forgetButton.addEventListener("click", async () => {
    if (busy) {
      return;
    }
    if (!confirmTimer) {
      if (profiles.length > 1) {
        choosingRemoval = true;
        forgetButton.hidden = true;
        $("shortcutHint").hidden = true;
        $("forgetSelected").hidden = false;
        $("forgetAll").hidden = false;
        $("cancelForget").hidden = false;
        $("cancelForget").focus();
        return;
      }
      forgetButton.textContent = t("confirm");
      forgetButton.className = "link-button link-danger";
      confirmTimer = setTimeout(resetForget, CONFIRM_TIMEOUT_MS);
      return;
    }

    await run("forgetSelected", { id: savedLabel });
  });

  $("forgetSelected").addEventListener("click", () => run("forgetSelected", { id: savedLabel }));
  $("restoreLogin").addEventListener("click", () => run("restoreLogin", { id: savedLabel }));
  $("forgetAll").addEventListener("click", () => run("forget"));
  $("cancelForget").addEventListener("click", () => {
    resetForget();
    forgetButton.focus();
  });

  // Don't leave a revealed password in a second popup after Forget.
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName && areaName !== "local") return;
    if (changes.proxy && !changes.proxy.newValue) {
      displayDraft("");
      savedInput = "";
    }
    if (!busy && (changes.active || changes.proxy || changes.health || changes.lastError?.newValue)) {
      send("getStatus").then(
        (status) => {
          if (!busy) render(status);
        },
        () => {},
      );
    }
  });

  send("getStatus", { opened: true }).then(render, (error) => showError(error.message));
})();
