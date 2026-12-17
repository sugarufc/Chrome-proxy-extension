"use strict";

importScripts("shared.js");

const { message: t, parseProxyInput, formatProxyString, buildProxyConfig } = ProxyShared;

const AUTH_RETRY_LIMIT = 2;
const AUTH_ATTEMPTS_MAX = 4096;
const AUTH_WINDOW_MS = 120_000;
const SWITCH_WINDOW_MS = 25_000;
const CACHE_WARNING = t("cache");
const RESTORED_MESSAGE = t("restored");
const AUTH_FAILURE_MESSAGE = t("authFail");
const CONTROLLED = "controlled_by_this_extension";
const CONTROL_LOST_MESSAGE = t("controlLost");
const TASK_TIMEOUT_MS = 10_000;
const TASK_TIMEOUT_MESSAGE = t("timeout");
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
let deadline = Infinity;
let iconState;
let authState;
let authGeneration = 0;
let pendingSwitch;
let shortcutLabel;

function invalidateAuth() {
  authGeneration++;
  authState = undefined;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.proxy || changes.active)) invalidateAuth();
});

function readAuth() {
  if (!authState) {
    const read = withTimeout(chrome.storage.local.get(["active", "proxy"]), 3000);
    authState = read;
    read.catch(() => {
      if (authState === read) authState = undefined;
    });
  }
  return authState;
}

// Chrome may preemptively send credentials before onAuthRequired. Record only
// session fingerprints and refuse an unsafe account change on that endpoint.
async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
}

const CACHE_PREFIX = "authEndpoint:";
async function checkLogin(proxy, remember = false) {
  const key = CACHE_PREFIX + (await digest(proxyLabel(proxy)));
  const previous = (await withTimeout(chrome.storage.session.get(key), 2000))[key];
  if (previous) {
    if (!previous.salt || previous.hash !== (await digest(previous.salt + formatProxyString(proxy))))
      throw new Error(CACHE_WARNING);
  } else if (remember) {
    const salt = crypto.randomUUID();
    await withTimeout(
      chrome.storage.session.set({ [key]: { salt, hash: await digest(salt + formatProxyString(proxy)) } }),
      2000,
    );
    return key;
  }
}

async function forgetLogins() {
  const records = await withTimeout(chrome.storage.session.get(null));
  const markers = Object.keys(records)
    .filter((key) => key.startsWith(CACHE_PREFIX))
    .map((key) => [key, true]);
  if (markers.length) await withTimeout(chrome.storage.session.set(Object.fromEntries(markers)));
}

function stopWatching() {
  if (!pendingSwitch) return;
  clearTimeout(pendingSwitch.timer);
  chrome.webRequest.onBeforeRequest.removeListener(trackNavigation);
  chrome.webRequest.onCompleted.removeListener(finishNavigation);
  chrome.webRequest.onErrorOccurred.removeListener(failNavigation);
  pendingSwitch = undefined;
}

function trackNavigation({ requestId, url }) {
  if (!pendingSwitch) return;
  // Direct connections cannot confirm whether the new server is reachable.
  if (url) {
    const host = new URL(url).hostname;
    if (!host.includes(".") || host.endsWith(".localhost") || host.startsWith("127.")) return;
  }
  pendingSwitch.requests.add(requestId);
}

function finishNavigation({ requestId, statusCode, fromCache }) {
  if (pendingSwitch?.requests.delete(requestId) && !fromCache && statusCode !== 407) stopWatching();
}

function failNavigation({ requestId, error }) {
  const attempt = pendingSwitch;
  if (!attempt?.requests.delete(requestId) || error !== "net::ERR_PROXY_CONNECTION_FAILED") return;
  return exclusive(async () => {
    if (attempt !== pendingSwitch) return;
    if (!matchesProxy(await proxySettings("get", {}), attempt.next) || attempt !== pendingSwitch) return;
    await rollbackSwitch(attempt.previous);
  });
}

// Listen only during a switch. Never retain URLs or issue a test request.
function watchSwitch(previous, next) {
  const filter = { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] };
  pendingSwitch = { previous, next, requests: new Set(), timer: setTimeout(stopWatching, SWITCH_WINDOW_MS) };
  pendingSwitch.timer.unref?.();
  chrome.webRequest.onBeforeRequest.addListener(trackNavigation, filter);
  chrome.webRequest.onCompleted.addListener(finishNavigation, filter);
  chrome.webRequest.onErrorOccurred.addListener(failNavigation, filter);
}

async function rollbackSwitch(previous) {
  stopWatching();
  await connectProxy(previous, false);
  await local.set({ lastError: RESTORED_MESSAGE });
  setIcon(true, RESTORED_MESSAGE, proxyLabel(previous));
}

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
function withTimeout(promise, ms = Math.max(1, Math.min(TASK_TIMEOUT_MS, deadline - Date.now()))) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(TASK_TIMEOUT_MESSAGE)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const local = {
  get: (keys) => withTimeout(chrome.storage.local.get(keys)),
  set: (values) => withTimeout(chrome.storage.local.set(values)),
  remove: (keys) => withTimeout(chrome.storage.local.remove(keys)),
  clear: () => withTimeout(chrome.storage.local.clear()),
};

// Bound each API wait so a timed-out task cannot resume alongside a newer task.
function exclusive(task) {
  const result = queue.then(async () => {
    deadline = Date.now() + TASK_TIMEOUT_MS;
    try {
      return await task();
    } finally {
      deadline = Infinity;
    }
  });
  queue = result.catch(() => {});
  return result;
}

function proxySettings(method, details, timeout) {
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
    timeout,
  );
}

// Icon updates are independent from control of the proxy.
function setIcon(active, error = "", label = "") {
  const suffix = active ? "-on" : "-off";
  const title = error || (active && label ? `Proxy Switcher · ${t("on")} (${label})` : `Proxy Switcher · ${t("off")}`);
  const state = suffix + title;
  if (iconState === state) return;
  iconState = state;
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
  const incognitoAllowed = await withTimeout(hasIncognitoAccess());
  const useRegularOnly = Boolean(proxy.username) && !incognitoAllowed;
  const scope = useRegularOnly ? "regular_only" : "regular";
  const { regularOnly } = await local.get("regularOnly");

  if (useRegularOnly) {
    if (!regularOnly) {
      await proxySettings("clear", { scope: "regular" });
      await local.set({ regularOnly: true });
    }
  } else if (regularOnly) {
    await proxySettings("clear", { scope: "regular_only" });
    await local.remove("regularOnly");
  }

  await proxySettings("set", { value: buildProxyConfig(proxy), scope });
  if (!matchesProxy(await proxySettings("get", {}), proxy)) {
    throw new Error(t("manage"));
  }
}

async function clearProxy() {
  const { regularOnly } = await local.get("regularOnly");
  await proxySettings("clear", { scope: "regular" });
  if (regularOnly) {
    await proxySettings("clear", { scope: "regular_only" });
    await local.remove("regularOnly");
  }
}

async function turnOff(error = "") {
  stopWatching();
  invalidateAuth();
  authAttempts.clear();
  try {
    await clearProxy();
  } finally {
    authFailing = false;
  }
  await local.set({ active: false, lastError: error });
  setIcon(false, error);
}

async function connectProxy(proxy, allowRollback = true) {
  await checkLogin(proxy);
  stopWatching();
  invalidateAuth();
  authFailing = false;
  authAttempts.clear();
  const previous = await local.get(["active", "proxy"]);
  await local.set({ proxy, active: true, lastError: "" });
  try {
    await applyProxy(proxy);
  } catch (error) {
    deadline = Math.max(deadline, Date.now() + 3000);
    if (allowRollback && previous.active && previous.proxy) {
      await local.set({ proxy: previous.proxy });
      try {
        await applyProxy(previous.proxy);
        setIcon(true, "", proxyLabel(previous.proxy));
      } catch {
        await turnOff(t("restoreFailed"));
      }
    } else {
      await turnOff(error.message);
    }
    throw error;
  }
  if (allowRollback && previous.active && previous.proxy && proxyLabel(previous.proxy) !== proxyLabel(proxy)) {
    watchSwitch(previous.proxy, proxy);
  }
  setIcon(true, "", proxyLabel(proxy));
}

function matchesProxy(settings, proxy) {
  const server = settings.value?.rules?.singleProxy;
  return (
    settings.levelOfControl === CONTROLLED &&
    settings.value?.mode === "fixed_servers" &&
    server?.host === proxy.host &&
    server.port === proxy.port &&
    (server.scheme || "http") === proxy.scheme
  );
}

async function getStatus(opened = false) {
  const [state, incognitoAllowed, shortcut] = await Promise.all([
    local.get(["disclaimerAccepted", "active", "proxy", "lastError"]),
    withTimeout(hasIncognitoAccess(), 1000).catch(() => false),
    (shortcutLabel ??= withTimeout(getShortcutLabel(), 1000).catch(() => "")),
  ]);
  const active = Boolean(state.active && state.proxy);
  const label = proxyLabel(state.proxy);
  const error = state.lastError || "";
  // A rollback is a notice about the switch, not a fault on the restored server.
  const acknowledge = opened && active && error === RESTORED_MESSAGE;
  if (acknowledge) await local.remove("lastError");
  setIcon(active, acknowledge ? "" : error, label);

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
  const old = await local.get(null);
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
    await local.set({ proxy });
  } else if (!old.proxy) {
    await local.set({ active: false });
  }
  await local.remove(OLD_KEYS);
  if (chrome.storage.session) {
    await withTimeout(chrome.storage.session.clear());
  }
}

// Chrome keeps the proxy across restarts, but re-applying it makes the state authoritative.
async function restore() {
  authFailing = false;
  await migrateOldData();
  const { active, proxy } = await local.get(["active", "proxy"]);

  if (!(active && proxy)) {
    await clearProxy();
    await local.set({ active: false, lastError: "" });
    setIcon(false);
    return;
  }

  try {
    await checkLogin(proxy);
    await applyProxy(proxy);
    await local.set({ lastError: "" });
    setIcon(true, "", proxyLabel(proxy));
  } catch (error) {
    await turnOff(error.message);
  }
}

async function toggleFromShortcut() {
  const { disclaimerAccepted, active, proxy } = await local.get(["disclaimerAccepted", "active", "proxy"]);
  if (active) {
    await turnOff();
    return;
  }
  if (!disclaimerAccepted || !proxy) {
    if (chrome.action && typeof chrome.action.openPopup === "function") {
      try {
        await withTimeout(chrome.action.openPopup());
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

  const generation = authGeneration;
  const snapshot = await readAuth();
  const { active, proxy } = snapshot;
  // Only the configured proxy gets the credentials, never a website asking for a login.
  const isOurProxy =
    String(details.challenger.host).toLowerCase() === proxy?.host &&
    active &&
    proxy &&
    proxy.username &&
    Number(details.challenger.port) === proxy.port;
  if (!isOurProxy) {
    return {};
  }
  // Share an in-flight check across a burst, never reuse a completed ownership decision.
  snapshot.check ??= proxySettings("get", {}, 3000).finally(() => {
    snapshot.check = undefined;
  });
  const settings = await snapshot.check;
  if (!matchesProxy(settings, proxy)) {
    return {};
  }
  if (authFailing || generation !== authGeneration) return { cancel: true };
  const now = Date.now();
  // Refuse excess work rather than evicting an in-flight retry counter.
  for (const [id, entry] of authAttempts) {
    if (now - entry.time < AUTH_WINDOW_MS) break;
    authAttempts.delete(id);
  }
  const last = authAttempts.get(details.requestId);
  if (!last && authAttempts.size >= AUTH_ATTEMPTS_MAX) return { cancel: true };
  if (last?.count >= AUTH_RETRY_LIMIT) {
    authFailing = true;
    try {
      await exclusive(async () => {
        const current = await local.get(["active", "proxy"]);
        if (
          generation !== authGeneration ||
          !current.active ||
          formatProxyString(current.proxy) !== formatProxyString(proxy)
        )
          return;
        if (pendingSwitch) await rollbackSwitch(pendingSwitch.previous);
        else await turnOff(AUTH_FAILURE_MESSAGE);
        // A single, definitively rejected first login was never accepted. Do not
        // release an earlier worker's marker or one shared by other requests.
        if (snapshot.onlyRequest === details.requestId) {
          const key = await snapshot.guard;
          if (key) await withTimeout(chrome.storage.session.remove(key));
        }
      });
    } catch {
      setIcon(true, TASK_TIMEOUT_MESSAGE);
    } finally {
      authFailing = false;
    }
    return { cancel: true };
  }
  authAttempts.delete(details.requestId);
  authAttempts.set(details.requestId, { time: now, count: (last?.count || 0) + 1 });
  try {
    // Serialize the first fingerprint write with switches and Forget. Later
    // challenges for this generation reuse the result without joining the queue.
    snapshot.guard ??= exclusive(() => (generation === authGeneration ? checkLogin(proxy, true) : undefined));
    await snapshot.guard;
  } catch {
    if (generation === authGeneration) invalidateAuth();
    return { cancel: true };
  }
  if (authFailing || generation !== authGeneration) return { cancel: true };
  if (snapshot.onlyRequest === undefined) snapshot.onlyRequest = details.requestId;
  else if (snapshot.onlyRequest !== details.requestId) snapshot.onlyRequest = null;
  return { authCredentials: { username: proxy.username, password: proxy.password } };
}

const COMMANDS = {
  getStatus: async () => {
    shortcutLabel = undefined;
    const { active, proxy } = await local.get(["active", "proxy"]);
    if (active && proxy && !matchesProxy(await proxySettings("get", {}), proxy)) await turnOff(CONTROL_LOST_MESSAGE);
  },
  acceptDisclaimer: () => local.set({ disclaimerAccepted: true }),
  connect: async (message) => {
    const { disclaimerAccepted } = await local.get("disclaimerAccepted");
    if (!disclaimerAccepted) {
      throw new Error(t("disclaimer"));
    }
    await connectProxy(parseProxyInput(message.input));
  },
  disconnect: () => turnOff(),
  forget: async () => {
    stopWatching();
    invalidateAuth();
    authFailing = false;
    authAttempts.clear();
    await clearProxy();
    const { disclaimerAccepted } = await local.get("disclaimerAccepted");
    await forgetLogins();
    await local.clear();
    if (disclaimerAccepted) {
      await local.set({ disclaimerAccepted: true });
    }
    setIcon(false);
  },
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const command = message && Object.hasOwn(COMMANDS, message.command) && COMMANDS[message.command];
  if (!command) {
    sendResponse({ ok: false, error: t("unknown") });
    return false;
  }

  exclusive(async () => {
    try {
      await command(message);
      return { ok: true, status: await getStatus(message.command === "getStatus" && message.opened) };
    } catch (error) {
      const status = await getStatus().catch(() => null);
      return { ok: false, error: error.message || t("generic"), ...(status ? { status } : {}) };
    }
  }).then(
    (response) => sendResponse(response),
    (error) => sendResponse({ ok: false, error: error.message || t("generic") }),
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
  const { active } = await local.get("active");
  if (active && (await proxySettings("get", {})).levelOfControl !== CONTROLLED) {
    await turnOff(CONTROL_LOST_MESSAGE);
  }
}

chrome.proxy.settings.onChange.addListener((details) => exclusive(() => onProxySettingsChange(details)));

chrome.commands.onCommand.addListener((command) =>
  command === "toggle-proxy" ? exclusive(toggleFromShortcut) : undefined,
);

chrome.runtime.onInstalled.addListener(() => exclusive(restore));
chrome.runtime.onStartup.addListener(() => exclusive(restore));
