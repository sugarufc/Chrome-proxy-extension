(function initProxyPopup() {
  "use strict";

  const CONFIRM_TIMEOUT_MS = 4_000;
  const $ = (id) => document.getElementById(id);
  const toggle = $("proxyToggle");
  const input = $("proxyInput");
  const forgetButton = $("forgetButton");
  const clearButton = $("clearButton");
  const switchButton = $("switchButton");
  let busy = false;
  let accepted = false;
  let initialized = false;
  let activeState = false;
  let savedInput = "";
  let confirmTimer = null;

  function send(command, payload = {}) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ command, ...payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (!response || !response.ok) {
          const error = new Error((response && response.error) || "Something went wrong.");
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
    clearButton.hidden = !hasText || busy;
    input.className = hasText && !busy ? "has-clear" : "";

    const draft = normalizedDraft(input.value);
    switchButton.hidden = !accepted || !activeState || !draft || draft === savedInput;
    switchButton.disabled = busy;
  }

  function syncControls() {
    $("switchLabel").hidden = !accepted;
    toggle.disabled = busy || !accepted;
    $("acceptButton").disabled = busy || !$("disclaimerCheckbox").checked;
    forgetButton.disabled = busy;
    syncInputActions();
  }

  function render(status, { syncInput = false } = {}) {
    accepted = status.accepted;
    activeState = status.active;
    savedInput = status.input || "";

    $("disclaimerSection").hidden = accepted;
    $("mainSection").hidden = !accepted;
    toggle.checked = status.active;

    $("statusCard").className = `status-line${status.active ? " status-on" : status.error ? " status-error" : ""}`;
    $("statusDot").className = `dot ${status.active ? "dot-on" : status.error ? "dot-error" : ""}`;
    const label = status.active ? `On · ${status.label}` : "Off";
    $("statusText").textContent = label;
    $("statusText").title = status.active ? status.label : "";
    showError(status.active ? "" : status.error);

    $("incognitoNotice").hidden = !status.incognitoNotice;
    if (status.shortcut) {
      $("shortcutHint").textContent = status.shortcut;
      $("shortcutHint").title = "Keyboard shortcut (change at chrome://extensions/shortcuts)";
      $("shortcutHint").hidden = false;
    } else {
      $("shortcutHint").hidden = true;
    }

    // Never overwrite what the user is typing; fill the field on open and after a successful connect.
    if (!initialized || syncInput) {
      input.value = status.input;
      initialized = true;
    }
    syncControls();
  }

  async function run(command, payload) {
    if (busy) {
      return;
    }
    busy = true;
    syncControls();
    try {
      render(await send(command, payload), { syncInput: command === "connect" });
    } catch (error) {
      if (error.status) {
        render(error.status);
      } else {
        toggle.checked = activeState;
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
    forgetButton.textContent = "Forget saved data";
    forgetButton.className = "link-button";
  }

  $("versionLabel").textContent = `Version ${chrome.runtime.getManifest().version}`;

  $("disclaimerCheckbox").addEventListener("change", syncControls);
  $("acceptButton").addEventListener("click", () => run("acceptDisclaimer"));

  function applyToggle() {
    showError("");
    run(toggle.checked ? "connect" : "disconnect", { input: input.value });
  }

  toggle.addEventListener("change", applyToggle);
  input.addEventListener("input", () => {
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
    input.value = "";
    showError("");
    syncInputActions();
    input.focus();
  });

  switchButton.addEventListener("click", () => {
    if (busy) {
      return;
    }
    showError("");
    run("connect", { input: input.value });
  });

  forgetButton.addEventListener("click", async () => {
    if (busy) {
      return;
    }
    if (!confirmTimer) {
      forgetButton.textContent = "Click again to confirm";
      forgetButton.className = "link-button link-danger";
      confirmTimer = setTimeout(resetForget, CONFIRM_TIMEOUT_MS);
      return;
    }

    resetForget();
    input.value = "";
    await run("forget");
    syncControls();
  });

  // The background can turn the proxy off by itself (for example after a rejected login).
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName && areaName !== "local") {
      return;
    }
    if (!busy && (changes.active || changes.lastError)) {
      send("getStatus").then(render, () => {});
    }
  });

  send("getStatus").then(render, (error) => showError(error.message));
})();
