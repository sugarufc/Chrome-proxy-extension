"use strict";

importScripts("shared.js");

const { message: t, serverHost, parseProxyInput, formatProxyString, buildProxyConfig } = ProxyShared;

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
  if (area === "local" && (changes.proxy || changes.active)) {
    if (changes.active) monitoring = Boolean(changes.active.newValue);
    invalidateAuth();
  }
});

// Keep inactive credentials out of the webRequest path. The current proxy is
// already a complete profile in 4.x; never duplicate it in the saved list.
async function readState(includeProfiles = false) {
  const keys = ["active", "proxy", "disclaimerAccepted", "lastError", "health", "regularOnly"];
  if (includeProfiles) keys.push("otherProxies", "verifiedEndpoint");
  const state = await local.get(keys);
  // Updating clears 4.3's session-only credentials. Don't promote them to disk
  // or silently connect to the same server without authentication.
  state.missing = Boolean(state.proxy?.sessionKey);
  return state;
}

function savedProxies(state) {
  const others = state.otherProxies || [];
  return state.proxy && !state.missing ? [state.proxy, ...others] : others;
}

function saveProxy(state, proxy, changes) {
  const id = proxyLabel(proxy);
  const profiles = savedProxies(state);
  const otherProxies = profiles.filter((item) => proxyLabel(item) !== id);
  const old = profiles.find((item) => proxyLabel(item) === id);
  // Preserve only the original login across multiple edits. Never copy it to a different endpoint.
  const backup = old?.previousLogin || (old?.username && { username: old.username, password: old.password });
  if (backup && (backup.username !== proxy.username || backup.password !== proxy.password)) {
    proxy = { ...proxy, previousLogin: backup };
  }
  return local.set({ proxy, otherProxies, ...changes });
}

async function restoreLogin({ id }) {
  const state = await readState(true);
  if (!state.disclaimerAccepted || !state.proxy?.previousLogin || id !== proxyLabel(state.proxy)) {
    throw new Error(t("invalid"));
  }
  const { previousLogin, ...server } = state.proxy;
  const proxy = { ...server, username: previousLogin.username, password: previousLogin.password };
  if (state.active) return connectProxy(proxy);
  await checkLogin(proxy);
  await saveProxy(state, proxy, { lastError: "" });
}

async function selectProxy({ id }) {
  const state = await readState(true);
  if (!state.disclaimerAccepted) throw new Error(t("disclaimer"));
  const proxy = savedProxies(state).find((item) => proxyLabel(item) === id);
  if (!proxy) throw new Error(t("invalid"));
  if (proxy === state.proxy) return;
  if (state.active) await connectProxy(proxy);
  else await saveProxy(state, proxy, { lastError: "" });
}

async function forgetSelected({ id }) {
  const state = await readState(true);
  if (!id || id !== proxyLabel(state.proxy)) throw new Error(t("invalid"));
  await turnOff();
  if (!state.otherProxies?.length) return forgetLogins();
  const [proxy, ...otherProxies] = state.otherProxies;
  await local.set({ proxy, otherProxies });
  // Keep the hashed endpoint guard until Chrome drops its own auth cache.
  await withTimeout(chrome.storage.session.remove(CACHE_PREFIX + (await digest(id))));
}

function readAuth() {
  if (!authState) {
    const read = withTimeout(readState(), 3000);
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
async function checkLogin(proxy, recordAttempt = false) {
  const key = CACHE_PREFIX + (await digest(proxyLabel(proxy)));
  const [session, disk] = await Promise.all([withTimeout(chrome.storage.session.get(key), 2000), local.get(key)]);
  const previous = session[key];
  if (previous) {
    if (!previous.salt || previous.hash !== (await digest(previous.salt + formatProxyString(proxy))))
      throw new Error(CACHE_WARNING);
    return;
  }
  if (disk[key]) {
    // Reload clears session storage but not Chrome's auth cache. A marked endpoint cannot
    // change its saved login without passing this check. Forget leaves no match to trust.
    const saved = savedProxies(await readState(true)).find((item) => proxyLabel(item) === proxyLabel(proxy));
    if (!saved?.username || formatProxyString(saved) !== formatProxyString(proxy)) throw new Error(CACHE_WARNING);
  }
  if (recordAttempt && !disk[key]) {
    const salt = crypto.randomUUID();
    await local.set({ [key]: true });
    await withTimeout(
      chrome.storage.session.set({ [key]: { salt, hash: await digest(salt + formatProxyString(proxy)) } }),
      2000,
    );
    return key;
  }
}

// Worker wakeups and extension updates are not new browser sessions.
async function expireMarkers() {
  const [records, session] = await Promise.all([local.get(null), withTimeout(chrome.storage.session.get(null))]);
  const keys = Object.keys(records).filter((key) => key.startsWith(CACHE_PREFIX) && !session[key]);
  if (keys.length) await local.remove(keys);
}

async function forgetLogins() {
  const records = await local.get(null);
  const keys = Object.keys(records).filter((key) => key !== "disclaimerAccepted" && !key.startsWith(CACHE_PREFIX));
  await local.remove(keys);
  await withTimeout(chrome.storage.session.clear());
}

// Only top-level navigations count. Never store URLs or make a probe request.
const navigationFilter = { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] };
const navigations = new Set();
let routeGeneration = 0;
let changing = false;
let monitoring;

function resetRoute() {
  routeGeneration++;
  clearTimeout(pendingSwitch?.timer);
  pendingSwitch = undefined;
  navigations.clear();
  invalidateAuth();
  authAttempts.clear();
  authFailing = false;
}

function trackNavigation({ requestId, url }) {
  if (changing || monitoring === false) return;
  navigations.delete(requestId);
  if (url) {
    const host = new URL(url).hostname;
    if (
      (!host.includes(".") && !host.startsWith("[")) ||
      host.endsWith(".localhost") ||
      /^(127\.|169\.254\.|\[::1\]|\[fe[89ab])/i.test(host)
    )
      return;
  }
  if (navigations.size >= 512) navigations.delete(navigations.values().next().value);
  navigations.add(requestId);
}

function finishNavigation({ requestId, fromCache, statusCode, error, incognito }) {
  if (!navigations.delete(requestId) || fromCache || changing) return;
  const failed = error === "net::ERR_PROXY_CONNECTION_FAILED" || error === "net::ERR_PROXY_CERTIFICATE_INVALID";
  if (!failed && (error || !(statusCode >= 200 && statusCode < 400))) return;
  const generation = routeGeneration;
  return exclusive(async () => {
    if (generation !== routeGeneration) return;
    const state = await readAuth();
    monitoring = Boolean(state.active && state.proxy);
    if (!monitoring || state.missing || state.health === "blocked" || (incognito && state.regularOnly)) return;
    if (!failed && state.health === "ok") return;
    if (failed && state.health === "unreachable") return;
    if (!matchesProxy(await proxySettings("get", {}), state.proxy)) return;
    if (failed && pendingSwitch) return rollbackSwitch();
    const health = failed ? (state.health === "suspect" ? "unreachable" : "suspect") : "ok";
    const warning = health === "unreachable" ? t("unreachable") : "";
    // Keep an unread rollback notice, but never replay one the popup has acknowledged.
    const update = { health };
    if (!failed) update.verifiedEndpoint = proxyLabel(state.proxy);
    if (!failed && state.proxy.previousLogin) {
      update.proxy = { ...state.proxy };
      delete update.proxy.previousLogin;
    }
    if (warning || state.health === "unreachable") update.lastError = warning;
    await local.set(update);
    if (!failed) {
      clearTimeout(pendingSwitch?.timer);
      pendingSwitch = undefined;
    }
    state.health = health;
    setIcon(true, warning, proxyLabel(state.proxy));
  });
}

function watchSwitch(previous) {
  const timer = setTimeout(() => {
    pendingSwitch = undefined;
  }, SWITCH_WINDOW_MS);
  timer.unref?.();
  pendingSwitch = { previous, timer };
}

async function rollbackSwitch() {
  await connectProxy(pendingSwitch.previous, true);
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

async function applyProxy(proxy, previousScope) {
  const hasLogin = Boolean(proxy.username || proxy.sessionKey);
  const regularOnly = hasLogin && !(await withTimeout(hasIncognitoAccess()));
  const scope = regularOnly ? "regular_only" : "regular";
  // regular_only wins over regular. Install the replacement BEFORE clearing
  // the other scope so Chrome never sees a gap between two fixed servers.
  await proxySettings("set", { value: buildProxyConfig(proxy), scope });
  if (previousScope === undefined || Boolean(previousScope) !== regularOnly) {
    await proxySettings("clear", { scope: regularOnly ? "regular" : "regular_only" });
  }
  const settings = await proxySettings("get", {});
  if (!matchesProxy(settings, proxy)) {
    throw new Error(t(settings.levelOfControl === CONTROLLED ? "invalid" : "manage"));
  }
  return regularOnly;
}

async function clearProxy(regularOnly = false) {
  // Clear the active scope last. If either call fails, it remains in force.
  await proxySettings("clear", { scope: regularOnly ? "regular" : "regular_only" });
  await proxySettings("clear", { scope: regularOnly ? "regular_only" : "regular" });
}

async function turnOff(error = "") {
  const previous = await local.get(["active", "lastError", "health", "regularOnly", "verifiedEndpoint"]);
  changing = true;
  resetRoute();
  try {
    // Don't remove the route when the user's choice cannot be saved.
    await local.set({ active: false, health: "off", lastError: error, verifiedEndpoint: "" });
    try {
      await clearProxy(previous.regularOnly);
    } catch (failure) {
      await local.set(previous);
      throw failure;
    }
    monitoring = false;
    setIcon(false, error);
  } finally {
    changing = false;
    invalidateAuth();
  }
}

async function connectProxy(proxy, restoring = false) {
  await checkLogin(proxy);
  const previous = await readState(true);
  // Restoring a working server leaves health pending until the next page load.
  // Remember its ID across immediate retries, but never treat an edited login as verified.
  const verified = previous.health === "ok" ? proxyLabel(previous.proxy) : previous.verifiedEndpoint;
  const fallback = previous.active && savedProxies(previous).find((item) => proxyLabel(item) === verified);
  const sameEndpoint = fallback && proxyLabel(proxy) === verified;
  const verifiedEndpoint =
    fallback && (!sameEndpoint || formatProxyString(fallback) === formatProxyString(proxy)) ? verified : "";
  const notice = restoring ? RESTORED_MESSAGE : "";
  changing = true;
  resetRoute();
  try {
    const regularOnly = await applyProxy(proxy, Boolean(previous.regularOnly));
    await saveProxy(previous, proxy, {
      active: true,
      regularOnly,
      health: "pending",
      lastError: notice,
      verifiedEndpoint,
    });
  } catch (error) {
    deadline = Math.max(deadline, Date.now() + 3000);
    if (previous.active && previous.proxy) {
      try {
        await applyProxy(previous.proxy);
        setIcon(true, previous.lastError, proxyLabel(previous.proxy));
      } catch {
        await local.set({ health: "unreachable", lastError: t("restoreFailed") });
        setIcon(true, t("restoreFailed"));
      }
    } else {
      await clearProxy();
      await local.set({ active: false, lastError: error.message });
      setIcon(false, error.message);
    }
    throw error;
  } finally {
    changing = false;
    invalidateAuth();
  }
  if (!restoring && fallback && !sameEndpoint) watchSwitch(fallback);
  monitoring = true;
  setIcon(true, notice, proxyLabel(proxy));
}

function matchesProxy(settings, proxy) {
  const server = settings.value?.rules?.singleProxy;
  return (
    settings.levelOfControl === CONTROLLED &&
    settings.value?.mode === "fixed_servers" &&
    server?.host &&
    serverHost(server.host) === serverHost(proxy.host) &&
    server.port === proxy.port &&
    (server.scheme || "http") === proxy.scheme
  );
}

async function getStatus(opened = false, verify = false) {
  const [state, incognitoAllowed, shortcut] = await Promise.all([
    readState(true),
    withTimeout(hasIncognitoAccess(), 1000).catch(() => false),
    (shortcutLabel ??= withTimeout(getShortcutLabel(), 1000).catch(() => "")),
  ]);
  let active = Boolean(state.active && state.proxy);
  let label = proxyLabel(state.proxy);
  if (verify && active) {
    const settings = await proxySettings("get", {});
    const server = settings.value?.rules?.singleProxy;
    if (settings.levelOfControl !== CONTROLLED) {
      await turnOff(CONTROL_LOST_MESSAGE);
      active = false;
      state.lastError = CONTROL_LOST_MESSAGE;
    } else if (!matchesProxy(settings, state.proxy)) {
      // Do not clear an unexpected live route merely because the popup was opened.
      active = Boolean(server);
      if (server)
        label = proxyLabel({
          ...server,
          scheme: server.scheme || "http",
          host: server.host.includes(":") ? "[" + serverHost(server.host) + "]" : server.host,
        });
      state.health = "unreachable";
      state.lastError = t("restoreFailed");
    }
  }
  const error = state.lastError || "";
  monitoring = active;
  // A rollback is a notice about the switch, not a fault on the restored server.
  const acknowledge = opened && active && error === RESTORED_MESSAGE;
  if (acknowledge) await local.remove("lastError");
  setIcon(active, acknowledge ? "" : error, label);

  return {
    accepted: Boolean(state.disclaimerAccepted),
    active,
    label,
    input: state.missing ? "" : formatProxyString(state.proxy),
    canRestoreLogin: Boolean(state.proxy?.previousLogin),
    profiles: savedProxies(state).map(proxyLabel),
    health: active ? state.health || "pending" : "off",
    error,
    incognitoNotice: Boolean(active && (state.proxy?.username || state.missing) && !incognitoAllowed),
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

// Prefer the connected snapshot, then the selected entry, then the remaining valid endpoints.
function importProfiles(old) {
  const profiles = Array.isArray(old.proxyProfiles) ? old.proxyProfiles.filter(Boolean) : [];
  const passwords = old.profilePasswords || {};
  const selected = profiles.find((item) => item.id === old.selectedProfileId);
  const primary = old.activeProxy || selected || old.proxyProfile;
  const id = old.activeProxy ? old.activeProfileId : old.selectedProfileId;
  const passwordFor = (key) =>
    key && Object.hasOwn(passwords, key) && typeof passwords[key] === "string" ? passwords[key] : "";
  const linked = profiles.find((item) => item.id === id);
  // An old active snapshot can outlive an edit to its linked profile.
  const matches =
    !linked ||
    (proxyLabel(linked).toLowerCase() === proxyLabel(primary).toLowerCase() &&
      (linked.username || "") === (primary?.username || ""));
  const current = importOldProxy(primary, matches ? passwordFor(id) || old.savedPassword : "");
  const imported = new Map();
  function add(proxy) {
    if (proxy && !imported.has(proxyLabel(proxy))) imported.set(proxyLabel(proxy), proxy);
  }
  add(current);
  if (selected) add(importOldProxy(selected, passwordFor(selected.id)));
  for (const item of profiles) add(importOldProxy(item, passwordFor(item.id)));
  const [proxy, ...otherProxies] = imported.values();
  // Never connect a different server just because the original could not be migrated.
  return { ...(proxy ? { proxy, otherProxies } : {}), active: Boolean(current && old.active) };
}

async function migrateOldData() {
  const old = await local.get(null);
  if (!OLD_KEYS.some((key) => key in old)) {
    return;
  }

  // One write before cleanup: a failed import keeps all source data for the next run.
  if (!old.proxy) await local.set(importProfiles(old));
  await local.remove(OLD_KEYS);
  if (chrome.storage.session) {
    await withTimeout(chrome.storage.session.clear());
  }
}

async function restore(startup = false) {
  resetRoute();
  if (startup) await expireMarkers();
  await migrateOldData();
  const state = await readState();
  const { active, proxy } = state;
  monitoring = Boolean(active && proxy);
  if (!(active && proxy)) {
    await clearProxy();
    await local.set({ active: false, lastError: "" });
    setIcon(false);
    return;
  }
  try {
    const regularOnly = await applyProxy(proxy);
    await checkLogin(proxy);
    if (state.missing) throw new Error(t("expired"));
    if (!startup && state.health === "blocked" && state.lastError !== CACHE_WARNING)
      throw new Error(state.lastError || AUTH_FAILURE_MESSAGE);
    await local.set({ lastError: "", health: "pending", regularOnly, verifiedEndpoint: "" });
    setIcon(true, "", proxyLabel(proxy));
  } catch (error) {
    // A restart without session credentials must not silently enable a direct connection.
    await blockLogin(proxy, error.message);
  } finally {
    invalidateAuth();
  }
}

async function blockLogin(proxy, message) {
  await local.set({ health: "blocked", lastError: message });
  setIcon(true, message, proxyLabel(proxy));
}

async function toggleFromShortcut() {
  const { disclaimerAccepted, active, proxy, missing } = await readState();
  if (active) {
    await turnOff();
    return;
  }
  if (!disclaimerAccepted || !proxy || missing) {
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
  } catch (error) {
    setIcon(false, error.message);
  }
}

async function releaseRejected(snapshot, generation) {
  if (generation !== authGeneration || snapshot.outstanding?.size !== 0) return;
  const key = await snapshot.guard;
  if (!key) return;
  await local.remove(key);
  await withTimeout(chrome.storage.session.remove(key));
}

async function respondToAuth(details) {
  if (details.isProxy !== true || !details.challenger) {
    return {};
  }
  // A new server can challenge immediately, before its storage write completes.
  if (changing) await withTimeout(queue, 2000);
  if (changing) return { cancel: true };
  const generation = authGeneration;
  const snapshot = await readAuth();
  const { active, proxy } = snapshot;
  if (
    !active ||
    !proxy ||
    serverHost(String(details.challenger.host)) !== serverHost(proxy.host) ||
    Number(details.challenger.port) !== proxy.port
  )
    return {};
  if (snapshot.missing) return { cancel: true };
  if (!proxy.username) return {};
  if (generation !== authGeneration) return { cancel: true };
  // A repeated challenge for the same request means Chrome rejected that attempt.
  // Never unlock a login while another request could have succeeded.
  const refused = snapshot.outstanding?.delete(details.requestId);
  if (authFailing || snapshot.health === "blocked") {
    if (refused && !snapshot.outstanding.size) await exclusive(() => releaseRejected(snapshot, generation));
    return { cancel: true };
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
        if (generation !== authGeneration) return;
        const current = await readState();
        if (!current.active || formatProxyString(current.proxy) !== formatProxyString(proxy)) return;
        await releaseRejected(snapshot, generation);
        if (pendingSwitch) await rollbackSwitch();
        else {
          snapshot.health = "blocked";
          await blockLogin(proxy, AUTH_FAILURE_MESSAGE);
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
    const key = await snapshot.guard;
    if (key && snapshot.outstanding === undefined) snapshot.outstanding = new Set();
  } catch {
    if (generation === authGeneration) invalidateAuth();
    return { cancel: true };
  }
  if (authFailing || generation !== authGeneration) return { cancel: true };
  if (snapshot.outstanding) {
    if (snapshot.outstanding.size >= AUTH_ATTEMPTS_MAX) snapshot.outstanding = null;
    else snapshot.outstanding.add(details.requestId);
  }
  return { authCredentials: { username: proxy.username, password: proxy.password } };
}

const COMMANDS = {
  getStatus: () => {
    shortcutLabel = undefined;
  },
  acceptDisclaimer: () => local.set({ disclaimerAccepted: true }),
  selectProxy,
  restoreLogin,
  forgetSelected,
  connect: async (message) => {
    const { disclaimerAccepted } = await local.get("disclaimerAccepted");
    if (!disclaimerAccepted) {
      throw new Error(t("disclaimer"));
    }
    await connectProxy(parseProxyInput(message.input));
  },
  disconnect: () => turnOff(),
  forget: async () => {
    await turnOff();
    await forgetLogins();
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
      const refresh = message.command === "getStatus";
      return { ok: true, status: await getStatus(refresh && message.opened, refresh) };
    } catch (error) {
      const status = await getStatus(false, true).catch(() => null);
      return { ok: false, error: error.message || t("generic"), ...(status ? { status } : {}) };
    }
  }).then(
    (response) => sendResponse(response),
    (error) => sendResponse({ ok: false, error: error.message || t("generic") }),
  );
  return true;
});

// Keep registration order stable across worker restarts. Removing and re-adding
// these listeners can lose the first navigation on wakeup. Skip work when off.
chrome.webRequest.onBeforeRequest.addListener(trackNavigation, navigationFilter);
chrome.webRequest.onCompleted.addListener(finishNavigation, navigationFilter);
chrome.webRequest.onErrorOccurred.addListener(finishNavigation, navigationFilter);

chrome.webRequest.onAuthRequired.addListener(
  (details, callback) => {
    respondToAuth(details)
      .catch(() => (details.isProxy ? { cancel: true } : {}))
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

// A command-line unpacked extension can get "install" instead of onStartup on relaunch.
// Never expire the cache protection on "update" (including the Reload button).
chrome.runtime.onInstalled.addListener((details) => exclusive(() => restore(details?.reason === "install")));
chrome.runtime.onStartup.addListener(() => exclusive(() => restore(true)));
