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
  const remember = $("rememberLogin");
  let savedRemember = false;
  let loginChoice = null;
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
    "remember",
    "httpNotice",
  ]) {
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

  function parsedDraft(text) {
    try {
      return ProxyShared.parseProxyInput(text);
    } catch {
      return null;
    }
  }

  function syncInputActions() {
    const hasText = Boolean(input.value);
    revealButton.hidden = !hasText || busy;
    if (!hasText || (busy && visible)) displayDraft(draftValue());
    clearButton.hidden = !hasText || busy;
    input.className = hasText && !busy ? "has-clear" : "";

    const raw = draftValue();
    const proxy = hasText && parsedDraft(raw);
    const draft = proxy ? ProxyShared.formatProxyString(proxy) : raw.trim();
    const same = draft === savedInput;
    $("loginOptions").hidden = !proxy?.username;
    $("httpNotice").hidden = proxy?.scheme !== "http";
    remember.checked = Boolean(proxy?.username && (loginChoice ?? (same && savedRemember)));
    remember.disabled = busy;
    switchButton.hidden = !accepted || !activeState || !draft || same;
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
    const changed = savedInput !== (status.input || "");
    savedInput = status.input || "";
    savedRemember = Boolean(status.remember);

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
    if (status.shortcut) {
      $("shortcutHint").textContent = status.shortcut;
      $("shortcutHint").title = t("shortcut");
      $("shortcutHint").hidden = false;
    } else {
      $("shortcutHint").hidden = true;
    }

    // Never overwrite what the user is typing; fill the field on open and after a successful connect.
    if (!initialized || syncInput || (wasSaved && changed)) {
      loginChoice = null;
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
      render(await send(command, payload), { syncInput: command === "connect" || command === "forget" });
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
      if (command === "setRemember") loginChoice = null;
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
    if (toggle.checked) run("connect", { input: draftValue(), remember: remember.checked });
    else run("disconnect");
  }

  remember.addEventListener("change", () => {
    const proxy = parsedDraft(draftValue());
    loginChoice = remember.checked;
    if (proxy?.username && ProxyShared.formatProxyString(proxy) === savedInput) {
      run("setRemember", { input: savedInput, remember: remember.checked });
      return;
    }
    syncInputActions();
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
      loginChoice = null;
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
    loginChoice = null;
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
    loginChoice = null;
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
    run("connect", { input: draftValue(), remember: remember.checked });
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

  // Don't leave a revealed password in a second popup after Forget.
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName && areaName !== "local") return;
    if (changes.proxy && !changes.proxy.newValue) {
      loginChoice = null;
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
