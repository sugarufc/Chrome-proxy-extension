(function initProxyPopup() {
  "use strict";

  const CONFIRM_TIMEOUT_MS = 4_000;
  const $ = (id) => document.getElementById(id);
  const toggle = $("proxyToggle");
  const input = $("proxyInput");
  const forgetButton = $("forgetButton");
  let busy = false;
  let accepted = false;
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

  function syncControls() {
    toggle.disabled = busy || !accepted;
    $("acceptButton").disabled = busy || !$("disclaimerCheckbox").checked;
    forgetButton.disabled = busy;
  }

  function render(status, { syncInput = false } = {}) {
    accepted = status.accepted;
    $("disclaimerSection").hidden = accepted;
    $("mainSection").hidden = !accepted;
    syncControls();
    toggle.checked = status.active;

    $("statusDot").className = `dot ${status.active ? "dot-on" : status.error ? "dot-error" : ""}`;
    const label = status.active ? `On · ${status.label}` : "Off";
    $("statusText").textContent = label;
    $("statusText").title = status.active ? status.label : "";
    showError(status.active ? "" : status.error);

    // Never overwrite what the user is typing; fill the field on open and after a successful connect.
    if (!input.value || syncInput) {
      input.value = status.input;
    }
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
        toggle.checked = false;
      }
      showError(error.message);
    } finally {
      busy = false;
      // The switch stays locked until the disclaimer is accepted (also right after "Forget").
      syncControls();
    }
  }

  function resetForget() {
    clearTimeout(confirmTimer);
    confirmTimer = null;
    forgetButton.textContent = "Forget saved data";
  }

  $("versionLabel").textContent = `Version ${chrome.runtime.getManifest().version}`;

  $("disclaimerCheckbox").addEventListener("change", syncControls);
  $("acceptButton").addEventListener("click", () => run("acceptDisclaimer"));

  function applyToggle() {
    showError("");
    run(toggle.checked ? "connect" : "disconnect", { input: input.value });
  }

  toggle.addEventListener("change", applyToggle);
  input.addEventListener("input", () => showError(""));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !toggle.disabled) {
      event.preventDefault();
      toggle.checked = true;
      applyToggle();
    }
  });

  forgetButton.addEventListener("click", async () => {
    if (busy) {
      return;
    }
    if (!confirmTimer) {
      forgetButton.textContent = "Click again to confirm";
      confirmTimer = setTimeout(resetForget, CONFIRM_TIMEOUT_MS);
      return;
    }

    resetForget();
    input.value = "";
    await run("forget");
    $("disclaimerCheckbox").checked = false;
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
