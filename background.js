"use strict";

importScripts("shared.js");

const { parseProxyInput, formatProxyString, buildProxyConfig } = ProxyShared;

const AUTH_RETRY_LIMIT = 2;
const AUTH_ATTEMPTS_MAX = 100;
const AUTH_FAILURE_MESSAGE = "Proxy authentication failed. Proxy turned off.";
const CONTROLLED = "controlled_by_this_extension";
const CONTROL_LOST_MESSAGE = "Another extension or a policy took over Chrome's proxy settings. Proxy turned off.";
const TASK_TIMEOUT_MS = 10_000;
const TASK_TIMEOUT_MESSAGE = "Chrome did not respond in time. Try again.";
// Keys written by older versions (profiles, session passwords, ...). Imported once, then removed.
const OLD_KEYS = [
  "proxyProfile",
  "proxyProfiles",
  "selectedProfileId",
  "activeProfileId",
  "activeProxy",
  "profilePasswords",
  "savedPassword",
  "parsedProxy",
  "lastProxyError",
  "schemaVersion",
  "proxyUrl",
  "proxyAuth",
  "encryptionKey",
  "bypassList",
  "directConnectList",
  "rememberPassword",
  "encryptedPassword",
  "encryptionSalt",
  "pinVerifier",
];

// Challenges seen per request id: Chrome repeats the challenge for the same request
// when the credentials were rejected.
const authAttempts = new Map();
let authFailing = false;
let queue = Promise.resolve();

function proxyLabel(proxy) {
  return proxy && proxy.host ? `${proxy.scheme}://${proxy.host}:${proxy.port}` : "";
}

function hasIncognitoAccess() {
  const ext = chrome.extension;
  if (!ext || typeof ext.isAllowedIncognitoAccess !== "function") {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    try {
      ext.isAllowedIncognitoAccess((allowed) => {
        resolve(chrome.runtime.lastError ? false : Boolean(allowed));
      });
    } catch (_error) {
      resolve(false);
    }
  });
}

function getShortcutLabel() {
  if (!chrome.commands || typeof chrome.commands.getAll !== "function") {
    return Promise.resolve("");
  }
  return new Promise((resolve) => {
    try {
      chrome.commands.getAll((commands) => {
        if (chrome.runtime.lastError || !Array.isArray(commands)) {
          resolve("");
          return;
        }
        const toggleCommand = commands.find((item) => item.name === "toggle-proxy");
        resolve((toggleCommand && toggleCommand.shortcut) || "");
      });
    } catch (_error) {
      resolve("");
    }
  });
}

// A Chrome API that never answers must not block every later command.
function withTimeout(promise, ms = TASK_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(TASK_TIMEOUT_MESSAGE)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// State-changing work runs one at a time, so a quick toggle can never interleave.
// The outer timeout is a safety net longer than individual Chrome API timeouts so rollbacks can finish.
function exclusive(task) {
  const result = queue.then(() => withTimeout(task(), TASK_TIMEOUT_MS * 3));
  queue = result.catch(() => {});
  return result;
}

function proxySettings(method, details) {
  return withTimeout(
    new Promise((resolve, reject) => {
      chrome.proxy.settings[method](details, (result) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve(result);
      });
    }),
  );
}

// "!" on the icon means the proxy is off because of an error; the popup shows the reason.
function setIcon(active, error = "", label = "") {
  const suffix = active ? "-on" : "-off";
  const title = error || (active && label ? `Proxy Switcher · On (${label})` : "Proxy Switcher · Off");
  chrome.action.setBadgeText({ text: error ? "!" : "" });
  if (error) {
    chrome.action.setBadgeBackgroundColor({ color: "#d93025" });
  }
  chrome.action.setTitle({ title });
  chrome.action.setIcon({
    path: {
      16: `icons/icon16${suffix}.png`,
      32: `icons/icon32${suffix}.png`,
      48: `icons/icon48${suffix}.png`,
      128: `icons/icon128${suffix}.png`,
    },
  });
}

async function applyProxy(proxy) {
  const incognitoAllowed = await hasIncognitoAccess();
  const useRegularOnly = Boolean(proxy.username) && !incognitoAllowed;
  const scope = useRegularOnly ? "regular_only" : "regular";
  const { regularOnly } = await chrome.storage.local.get("regularOnly");

  if (useRegularOnly) {
    if (!regularOnly) {
      try {
        await proxySettings("clear", { scope: "regular" });
      } catch (_error) {
        // Ignore clear errors before applying regular_only.
      }
      await chrome.storage.local.set({ regularOnly: true });
    }
  } else if (regularOnly) {
    try {
      await proxySettings("clear", { scope: "regular_only" });
    } catch (_error) {
      // Ignore stale regular_only clear failures.
    }
    await chrome.storage.local.remove("regularOnly");
  }

  await proxySettings("set", { value: buildProxyConfig(proxy), scope });
  const { levelOfControl } = await proxySettings("get", {});
  if (levelOfControl !== CONTROLLED) {
    throw new Error("Another extension or a policy is managing Chrome's proxy settings.");
  }
}

async function clearProxy() {
  const { regularOnly } = await chrome.storage.local.get("regularOnly");
  try {
    await proxySettings("clear", { scope: "regular" });
  } catch (_error) {
    // Nothing useful to do: the state below says "off" either way.
  }
  if (regularOnly) {
    try {
      await proxySettings("clear", { scope: "regular_only" });
    } catch (_error) {
      // Nothing useful to do: the state below says "off" either way.
    }
    await chrome.storage.local.remove("regularOnly");
  }
}

async function turnOff(error = "") {
  authAttempts.clear();
  await chrome.storage.local.set({ active: false, lastError: error });
  await clearProxy();
  setIcon(false, error);
  authFailing = false;
}

async function connectProxy(proxy) {
  authFailing = false;
  authAttempts.clear();
  await chrome.storage.local.set({ proxy, active: true, lastError: "" });
  try {
    await applyProxy(proxy);
  } catch (error) {
    await turnOff(error.message);
    throw error;
  }
  setIcon(true, "", proxyLabel(proxy));
}

async function getStatus() {
  const [state, incognitoAllowed, shortcut] = await Promise.all([
    chrome.storage.local.get(["disclaimerAccepted", "active", "proxy", "lastError"]),
    hasIncognitoAccess(),
    getShortcutLabel(),
  ]);
  const active = Boolean(state.active && state.proxy);
  const label = proxyLabel(state.proxy);
  const error = state.lastError || "";
  setIcon(active, active ? "" : error, label);

  return {
    accepted: Boolean(state.disclaimerAccepted),
    active,
    label,
    input: formatProxyString(state.proxy),
    error,
    incognitoNotice: Boolean(active && state.proxy && state.proxy.username && !incognitoAllowed),
    shortcut,
  };
}

// An old profile is kept only if it passes the same checks as a pasted proxy
// (HTTP/HTTPS, host, port 1-65535, a password for a username).
function importOldProxy(profile, password) {
  if (!profile || !profile.host || (profile.username && !password)) {
    return null;
  }
  try {
    return parseProxyInput(
      formatProxyString({
        scheme: String(profile.scheme || "").toLowerCase(),
        host: profile.host,
        port: profile.port,
        username: profile.username || "",
        password: profile.username ? password : "",
      }),
    );
  } catch (_error) {
    return null;
  }
}

// Pre-4.0 data had several profiles. Keep the proxy that was in use (or selected).
async function migrateOldData() {
  const old = await chrome.storage.local.get(null);
  if (!OLD_KEYS.some((key) => key in old)) {
    return;
  }

  const profiles = Array.isArray(old.proxyProfiles) ? old.proxyProfiles : [];
  // The password must belong to the same proxy: the connected one, otherwise the selected one.
  const profileId = old.activeProxy ? old.activeProfileId : old.selectedProfileId;
  const profile = old.activeProxy || profiles.find((item) => item.id === profileId) || old.proxyProfile;
  const password = ((old.profilePasswords || {})[profileId] || old.savedPassword || "").toString();
  const proxy = old.proxy ? null : importOldProxy(profile, password);

  if (proxy) {
    await chrome.storage.local.set({ proxy });
  } else if (!old.proxy) {
    await chrome.storage.local.set({ active: false });
  }
  await chrome.storage.local.remove(OLD_KEYS);
  if (chrome.storage.session) {
    await chrome.storage.session.clear();
  }
}

// Chrome keeps the proxy across restarts, but re-applying it makes the state authoritative.
async function restore() {
  authFailing = false;
  await migrateOldData();
  const { active, proxy } = await chrome.storage.local.get(["active", "proxy"]);

  if (!(active && proxy)) {
    await clearProxy();
    await chrome.storage.local.set({ active: false, lastError: "" });
    setIcon(false);
    return;
  }

  try {
    await applyProxy(proxy);
    await chrome.storage.local.set({ lastError: "" });
    setIcon(true, "", proxyLabel(proxy));
  } catch (error) {
    await turnOff(error.message);
  }
}

async function toggleFromShortcut() {
  const { disclaimerAccepted, active, proxy } = await chrome.storage.local.get([
    "disclaimerAccepted",
    "active",
    "proxy",
  ]);
  if (active) {
    await turnOff();
    return;
  }
  if (!disclaimerAccepted || !proxy) {
    if (chrome.action && typeof chrome.action.openPopup === "function") {
      try {
        await chrome.action.openPopup();
      } catch (_error) {
        // Older Chrome versions or headless environments without an open browser window may reject.
      }
    }
    return;
  }

  try {
    await connectProxy(proxy);
  } catch (_error) {
    // connectProxy has already turned the proxy off and flagged the icon.
  }
}

async function respondToAuth(details) {
  if (details.isProxy !== true || !details.challenger) {
    return {};
  }
  if (authFailing) {
    return { cancel: true };
  }

  const { active, proxy } = await chrome.storage.local.get(["active", "proxy"]);
  // Only the configured proxy gets the credentials, never a website asking for a login.
  // Chrome may report the resolved IP as the challenger host, so only the port is compared.
  const isOurProxy = active && proxy && proxy.username && Number(details.challenger.port) === proxy.port;
  if (!isOurProxy) {
    return {};
  }
  // If another extension or a policy has taken over, the challenge comes from someone else's proxy.
  const { levelOfControl } = await proxySettings("get", {});
  if (levelOfControl !== CONTROLLED) {
    return {};
  }
  if (authFailing) {
    return { cancel: true };
  }

  const attempts = (authAttempts.get(details.requestId) || 0) + 1;
  authAttempts.delete(details.requestId);
  if (attempts > AUTH_RETRY_LIMIT) {
    authFailing = true;
    authAttempts.clear();
    await exclusive(async () => {
      const current = await chrome.storage.local.get("active");
      if (current.active) {
        await turnOff(AUTH_FAILURE_MESSAGE);
      }
    });
    return { cancel: true };
  }

  authAttempts.set(details.requestId, attempts);
  if (authAttempts.size > AUTH_ATTEMPTS_MAX) {
    authAttempts.delete(authAttempts.keys().next().value);
  }
  return { authCredentials: { username: proxy.username, password: proxy.password } };
}

const COMMANDS = {
  getStatus: async () => {},
  acceptDisclaimer: () => chrome.storage.local.set({ disclaimerAccepted: true }),
  connect: async (message) => {
    const { disclaimerAccepted } = await chrome.storage.local.get("disclaimerAccepted");
    if (!disclaimerAccepted) {
      throw new Error("Accept the disclaimer first.");
    }
    await connectProxy(parseProxyInput(message.input));
  },
  disconnect: () => turnOff(),
  forget: async () => {
    authFailing = false;
    authAttempts.clear();
    await clearProxy();
    const { disclaimerAccepted } = await chrome.storage.local.get("disclaimerAccepted");
    await chrome.storage.local.clear();
    if (disclaimerAccepted) {
      await chrome.storage.local.set({ disclaimerAccepted: true });
    }
    setIcon(false);
  },
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const command = COMMANDS[message && message.command];
  if (!command) {
    sendResponse({ ok: false, error: "Unknown command." });
    return false;
  }

  exclusive(async () => {
    try {
      await command(message);
      return { ok: true, status: await getStatus() };
    } catch (error) {
      const status = await getStatus().catch(() => null);
      return { ok: false, error: error.message || "Something went wrong.", ...(status ? { status } : {}) };
    }
  }).then(
    (response) => sendResponse(response),
    (error) => sendResponse({ ok: false, error: error.message || "Something went wrong." }),
  );
  return true;
});

chrome.webRequest.onAuthRequired.addListener(
  (details, callback) => {
    respondToAuth(details)
      .catch(() => ({}))
      .then(callback);
  },
  { urls: ["<all_urls>"] },
  ["asyncBlocking"],
);

// Our own set/clear also fires this event; it is ignored because the state is already up to date.
async function onProxySettingsChange(details) {
  if (details.levelOfControl === CONTROLLED) {
    return;
  }
  const { active } = await chrome.storage.local.get("active");
  if (active) {
    await turnOff(CONTROL_LOST_MESSAGE);
  }
}

chrome.proxy.settings.onChange.addListener((details) => exclusive(() => onProxySettingsChange(details)));

chrome.commands.onCommand.addListener((command) =>
  command === "toggle-proxy" ? exclusive(toggleFromShortcut) : undefined,
);

chrome.runtime.onInstalled.addListener(() => exclusive(restore));
chrome.runtime.onStartup.addListener(() => exclusive(restore));
