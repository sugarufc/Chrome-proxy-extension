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
  for (const key of ["subtitle", "toggleCommand", "before", "policy", "storage", "agree", "proxyLabel", "formats"]) {
    $(key).textContent = t(key);
  }
  $("acceptButton").textContent = t("accept");
  $("switchLabel").title = t("toggleCommand");
  $("incognitoNotice").textContent = t("privateNotice");
  switchButton.textContent = t("switchProxy");
  tooltip(clearButton, "clear");
  tooltip(copyButton, "copy");
  resetForget();

  // The mask is display-only. Never substitute saved credentials into a changed address.
  function draftValue() {
    return masked && input.value === masked.display ? masked.raw : input.value;
  }

  function displayDraft(raw, show = false) {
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

  function normalizedDraft(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) {
      return "";
    }
    try {
      return ProxyShared.formatProxyString(ProxyShared.parseProxyInput(trimmed));
    } catch (_error) {
      return trimmed;
    }
  }

  function syncInputActions() {
    const hasText = Boolean(input.value);
    revealButton.hidden = !hasText || busy;
    if (!hasText || (busy && visible)) displayDraft(draftValue());
    clearButton.hidden = !hasText || busy;
    input.className = hasText && !busy ? "has-clear" : "";

    const draft = activeState ? normalizedDraft(draftValue()) : "";
    switchButton.hidden = !accepted || !activeState || !draft || draft === savedInput;
    switchButton.disabled = busy;
  }

  function syncControls() {
    $("switchLabel").hidden = !accepted;
    input.readOnly = busy;
    copyButton.disabled = busy;
    toggle.disabled = busy || !accepted;
    $("acceptButton").disabled = busy || !$("disclaimerCheckbox").checked;
    forgetButton.disabled = busy;
    syncInputActions();
  }

  function render(status, { syncInput = false } = {}) {
    const wasSaved = draftValue() === savedInput && Boolean(savedInput);
    accepted = status.accepted;
    activeState = status.active;
    savedInput = status.input || "";

    $("disclaimerSection").hidden = accepted;
    $("mainSection").hidden = !accepted;
    toggle.checked = status.active;

    $("statusCard").className = `status-line${status.active ? " status-on" : status.error ? " status-error" : ""}`;
    $("statusDot").className = `dot ${status.active ? "dot-on" : status.error ? "dot-error" : ""}`;
    const label = status.active ? t("on") + " · " + status.label : t("off");
    activeHost = status.active && status.label ? new URL(status.label).hostname : "";
    copyButton.hidden = !activeHost;
    resetCopy();
    $("statusText").textContent = label;
    $("statusText").title = status.active ? status.label : "";
    showError(status.error);

    $("incognitoNotice").hidden = !status.incognitoNotice;
    if (status.shortcut) {
      $("shortcutHint").textContent = status.shortcut;
      $("shortcutHint").title = t("shortcut");
      $("shortcutHint").hidden = false;
    } else {
      $("shortcutHint").hidden = true;
    }

    // Never overwrite what the user is typing; fill the field on open and after a successful connect.
    if (!initialized || syncInput || wasSaved) {
      displayDraft(status.input || "");
      initialized = true;
    }
    syncControls();
  }

  async function run(command, payload) {
    if (busy) {
      return;
    }
    busy = true;
    const oldStatus = $("statusText").textContent;
    const oldDot = $("statusDot").className;
    $("statusDot").className = "dot dot-busy";
    $("statusText").textContent = t("busy");
    syncControls();
    try {
      render(await send(command, payload), { syncInput: command === "connect" });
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

  toggle.addEventListener("change", applyToggle);
  input.addEventListener("paste", (event) => {
    const value = event.clipboardData?.getData("text/plain")?.trim();
    if (!value || busy) return;
    if (/[\r\n\t]/.test(value)) {
      event.preventDefault();
      showError(t("oneLine"));
      return;
    }
    if (masked || !input.value || (input.selectionStart === 0 && input.selectionEnd === input.value.length)) {
      event.preventDefault();
      displayDraft(value);
      showError("");
      syncInputActions();
    }
  });

  input.addEventListener("beforeinput", (event) => {
    if (!masked) return;
    if (input.selectionStart === 0 && input.selectionEnd === input.value.length) {
      masked = null;
      input.type = "password";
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

  clearButton.addEventListener("click", () => {
    if (busy) {
      return;
    }
    displayDraft("");
    showError("");
    syncInputActions();
    input.focus();
  });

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
      forgetButton.textContent = t("confirm");
      forgetButton.className = "link-button link-danger";
      confirmTimer = setTimeout(resetForget, CONFIRM_TIMEOUT_MS);
      return;
    }

    resetForget();
    displayDraft("");
    await run("forget");
    syncControls();
  });

  // The background can turn the proxy off by itself (for example after a rejected login).
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName && areaName !== "local") {
      return;
    }
    if (!busy && (changes.active || changes.proxy || changes.lastError?.newValue)) {
      send("getStatus").then(render, () => {});
    }
  });

  send("getStatus", { opened: true }).then(render, (error) => showError(error.message));
})();
