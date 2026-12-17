const assert = require("node:assert/strict");
const test = require("node:test");

const { loadBackground } = require("./helpers/load-extension-scripts.js");

const plain = (value) => JSON.parse(JSON.stringify(value));
const names = (chrome) => chrome.calls.map((call) => call.name);
const proxy = { scheme: "http", host: "proxy.example.com", port: 8080, username: "user", password: "secret" };
const challenge = (requestId, port = 8080) => ({ requestId, isProxy: true, challenger: { host: proxy.host, port } });

test("connect parses the pasted proxy, applies it and remembers it", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true } });

  const response = await send({ command: "connect", input: "http://user:secret@proxy.example.com:8080" });

  assert.equal(response.ok, true);
  assert.equal(response.status.active, true);
  assert.equal(response.status.label, "http://proxy.example.com:8080");
  assert.deepEqual(plain(chrome.storage.local.data.proxy), proxy);
  assert.equal(chrome.storage.local.data.active, true);
  assert.deepEqual(plain(chrome.calls[0].details.value.rules), {
    singleProxy: { scheme: "http", host: "proxy.example.com", port: 8080 },
    bypassList: ["localhost", "127.0.0.1", "<local>"],
  });
  assert.equal(chrome.calls[0].details.scope, "regular");
  assert.equal(chrome.action.icons.at(-1), "icons/icon16-on.png");
  assert.equal(chrome.action.title.at(-1), "Proxy Switcher · On (http://proxy.example.com:8080)");
});

test("connect rejects bad input without touching Chrome settings", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true } });

  for (const input of ["", "socks5://127.0.0.1:1080", "http://user@host:8080", "host"]) {
    const response = await send({ command: "connect", input });
    assert.equal(response.ok, false, input);
    assert.equal(response.status.active, false);
  }

  assert.deepEqual(chrome.calls, []);
  assert.equal(chrome.storage.local.data.active, undefined);
});

test("connect and the keyboard shortcut refuse to turn on before the disclaimer is accepted", async () => {
  const { chrome, send } = loadBackground({ local: { proxy } });

  const response = await send({ command: "connect", input: "proxy.example.com:8080" });
  assert.equal(response.ok, false);
  assert.match(response.error, /disclaimer/i);
  assert.equal(response.status.accepted, false);

  await chrome.commands.onCommand.listeners[0].listener("toggle-proxy");
  assert.deepEqual(chrome.calls, []);
  assert.equal(chrome.storage.local.data.active, undefined);
  assert.equal(chrome.action.popupOpened, 1);
});

test("connect turns everything off and reports the reason when Chrome refuses the settings", async () => {
  const failing = loadBackground({ local: { disclaimerAccepted: true }, setError: "Proxy settings are unavailable." });
  const response = await failing.send({ command: "connect", input: "proxy.example.com:8080" });

  assert.equal(response.ok, false);
  assert.equal(response.error, "Proxy settings are unavailable.");
  assert.equal(response.status.active, false);
  assert.equal(response.status.error, "Proxy settings are unavailable.");
  assert.equal(failing.chrome.storage.local.data.active, false);
  assert.equal(failing.chrome.storage.local.data.lastError, "Proxy settings are unavailable.");
  assert.ok(names(failing.chrome).includes("clear"));
  assert.equal(failing.chrome.action.icons.at(-1), "icons/icon16-off.png");

  const other = loadBackground({
    local: { disclaimerAccepted: true },
    levelOfControl: "controlled_by_other_extensions",
  });
  const blocked = await other.send({ command: "connect", input: "proxy.example.com:8080" });
  assert.match(blocked.error, /Another extension or a policy/);
  assert.equal(other.chrome.storage.local.data.active, false);
});

test("disconnect clears the proxy but keeps it saved for the next time", async () => {
  const { chrome, send } = loadBackground({ local: { active: true, proxy } });

  const response = await send({ command: "disconnect" });

  assert.equal(response.status.active, false);
  assert.equal(response.status.input, "http://user:secret@proxy.example.com:8080");
  assert.deepEqual(names(chrome), ["clear"]);
  assert.equal(chrome.action.icons.at(-1), "icons/icon16-off.png");
});

test("forget removes the saved proxy and credentials while keeping disclaimerAccepted", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true, active: true, proxy } });

  const response = await send({ command: "forget" });

  assert.deepEqual(plain(chrome.storage.local.data), { disclaimerAccepted: true });
  assert.equal(response.status.accepted, true);
  assert.equal(response.status.active, false);
  assert.equal(response.status.input, "");
  assert.ok(names(chrome).includes("clear"));
});

test("authenticated proxy uses regular_only when Incognito access is disabled and cleans up on switch or disconnect", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true }, incognitoAllowed: false });

  const authed = await send({ command: "connect", input: "http://user:secret@proxy.example.com:8080" });
  assert.equal(authed.ok, true);
  assert.equal(authed.status.incognitoNotice, true);
  assert.equal(chrome.calls.find((c) => c.name === "set").details.scope, "regular_only");
  assert.equal(chrome.storage.local.data.regularOnly, true);

  // Switching to an unauthenticated proxy cleans up regular_only and restores regular scope.
  const open = await send({ command: "connect", input: "proxy.example.com:8080" });
  assert.equal(open.status.incognitoNotice, false);
  assert.equal(chrome.storage.local.data.regularOnly, undefined);
  assert.equal(chrome.calls.at(-2).details.scope, "regular");

  // Switching back to authed uses regular_only again, and disconnect clears both scopes.
  await send({ command: "connect", input: "http://user:secret@proxy.example.com:8080" });
  await send({ command: "disconnect" });
  assert.equal(chrome.storage.local.data.regularOnly, undefined);
  assert.deepEqual(
    chrome.calls.slice(-2).map((c) => `${c.name}:${c.details.scope}`),
    ["clear:regular", "clear:regular_only"],
  );
});

test("status shows the saved proxy string, shortcut, and stored error while off", async () => {
  const { send } = loadBackground({ local: { disclaimerAccepted: true, proxy, lastError: "Something failed." } });

  const { status } = await send({ command: "getStatus" });

  assert.deepEqual(plain(status), {
    accepted: true,
    active: false,
    label: "http://proxy.example.com:8080",
    input: "http://user:secret@proxy.example.com:8080",
    error: "Something failed.",
    incognitoNotice: false,
    shortcut: "Alt+Shift+P",
  });
  assert.equal((await send({ command: "nope" })).ok, false);
});

test("acceptDisclaimer is remembered", async () => {
  const { chrome, send } = loadBackground();

  const response = await send({ command: "acceptDisclaimer" });

  assert.equal(response.status.accepted, true);
  assert.equal(chrome.storage.local.data.disclaimerAccepted, true);
});

test("commands run one at a time", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true } });

  const responses = await Promise.all([
    send({ command: "connect", input: "a.example.com:1" }),
    send({ command: "disconnect" }),
    send({ command: "connect", input: "b.example.com:2" }),
  ]);

  assert.deepEqual(
    responses.map((response) => response.ok),
    [true, true, true],
  );
  assert.deepEqual(names(chrome), ["set", "get", "clear", "set", "get"]);
  assert.equal(chrome.storage.local.data.proxy.host, "b.example.com");
  assert.equal(chrome.storage.local.data.active, true);
});

test("a Chrome API that never answers fails the command after a timeout, rolls back, and frees the queue", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true }, hang: "set" });

  const pending = send({ command: "connect", input: "proxy.example.com:8080" });
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(10_000);
  const response = await pending;

  assert.equal(response.ok, false);
  assert.match(response.error, /did not respond/);
  assert.equal(response.status.active, false);
  assert.equal(chrome.storage.local.data.active, false);
  assert.match(chrome.storage.local.data.lastError, /did not respond/);
  assert.equal(chrome.action.badge.at(-1), "!");
  assert.equal((await send({ command: "getStatus" })).ok, true);
});

test("a successful connect or disconnect clears the error flag on the icon", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true, proxy, lastError: "Old failure." } });

  await send({ command: "connect", input: "proxy.example.com:8080" });
  assert.equal(chrome.action.badge.at(-1), "");
  assert.equal(chrome.action.title.at(-1), "Proxy Switcher · On (http://proxy.example.com:8080)");
  await send({ command: "disconnect" });
  assert.equal(chrome.action.badge.at(-1), "");
  assert.equal(chrome.action.title.at(-1), "Proxy Switcher · Off");
});

test("proxy auth answers only the configured proxy", async () => {
  const { auth } = loadBackground({ local: { active: true, proxy } });

  assert.deepEqual(plain(await auth(challenge("a"))), { authCredentials: { username: "user", password: "secret" } });
  // A website login, another port, or a proxy without credentials never gets the password.
  assert.deepEqual(plain(await auth({ ...challenge("b"), isProxy: false })), {});
  assert.deepEqual(plain(await auth(challenge("c", 9090))), {});
  assert.deepEqual(plain(await auth({ requestId: "d", isProxy: true })), {});
});

test("proxy auth does nothing once another extension or a policy controls the proxy", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });
  chrome.proxy.levelOfControl = "controlled_by_other_extensions";

  assert.deepEqual(plain(await auth(challenge("a"))), {});
});

test("losing control of the proxy settings turns the proxy off and says why", async () => {
  const { chrome } = loadBackground({ local: { active: true, proxy } });
  const [{ listener: onChange }] = chrome.proxy.settings.onChange.listeners;

  await onChange({ levelOfControl: "controlled_by_this_extension" });
  assert.equal(chrome.storage.local.data.active, true);
  assert.deepEqual(chrome.calls, []);

  chrome.proxy.levelOfControl = "controlled_by_other_extensions";
  await onChange({ levelOfControl: "controlled_by_other_extensions" });
  assert.equal(chrome.storage.local.data.active, false);
  assert.match(chrome.storage.local.data.lastError, /took over/);
  assert.deepEqual(names(chrome), ["get", "clear"]);
  assert.equal(chrome.action.icons.at(-1), "icons/icon16-off.png");
  assert.equal(chrome.action.badge.at(-1), "!");

  // Our own clear fires the event again; nothing more happens while the proxy is off.
  await onChange({ levelOfControl: "controllable_by_this_extension" });
  assert.deepEqual(names(chrome), ["get", "clear"]);
});

test("proxy auth does nothing while the proxy is off or has no credentials", async () => {
  const off = loadBackground({ local: { active: false, proxy } });
  assert.deepEqual(plain(await off.auth(challenge("a"))), {});

  const open = loadBackground({ local: { active: true, proxy: { ...proxy, username: "", password: "" } } });
  assert.deepEqual(plain(await open.auth(challenge("a"))), {});
});

test("a rejected login turns the proxy off after two retries", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });

  assert.ok((await auth(challenge("r"))).authCredentials);
  assert.ok((await auth(challenge("r"))).authCredentials);
  assert.deepEqual(plain(await auth(challenge("r"))), { cancel: true });

  assert.equal(chrome.storage.local.data.active, false);
  assert.equal(chrome.storage.local.data.lastError, "Proxy authentication failed. Proxy turned off.");
  assert.ok(names(chrome).includes("clear"));
  assert.equal(chrome.action.badge.at(-1), "!");
  assert.equal(chrome.action.title.at(-1), "Proxy authentication failed. Proxy turned off.");
  // Other requests are no longer answered once the proxy is off.
  assert.deepEqual(plain(await auth(challenge("other"))), {});
});

test("concurrent auth challenges never resend bad credentials while turnOff is still clearing", async () => {
  let resolveClear;
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });
  chrome.proxy.settings.clear = (details, callback) => {
    chrome.calls.push({ name: "clear", details });
    resolveClear = callback;
  };

  await auth(challenge("r1"));
  await auth(challenge("r1"));
  await auth(challenge("r2"));
  await auth(challenge("r2"));

  const r1Third = auth(challenge("r1"));
  await new Promise((resolve) => setImmediate(resolve));

  // While r1's turnOff is waiting on chrome.proxy.settings.clear, r2 must be cancelled immediately.
  assert.deepEqual(plain(await auth(challenge("r2"))), { cancel: true });

  resolveClear();
  assert.deepEqual(plain(await r1Third), { cancel: true });
  assert.equal(chrome.storage.local.data.active, false);
});

test("many different requests never count as one rejected login", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });

  for (let index = 0; index < 250; index += 1) {
    assert.ok((await auth(challenge(`request-${index}`))).authCredentials);
  }

  assert.equal(chrome.storage.local.data.active, true);
});

test("browser start re-applies a proxy that was on and clears one that was off", async () => {
  const on = loadBackground({ local: { active: true, proxy, lastError: "old" } });
  await on.fire("runtime.onStartup");
  assert.deepEqual(names(on.chrome), ["set", "get"]);
  assert.equal(on.chrome.storage.local.data.lastError, "");
  assert.equal(on.chrome.action.icons.at(-1), "icons/icon16-on.png");

  const off = loadBackground({ local: { active: false, proxy } });
  await off.fire("runtime.onStartup");
  assert.deepEqual(names(off.chrome), ["clear"]);
  assert.equal(off.chrome.action.icons.at(-1), "icons/icon16-off.png");
});

test("proxy auth passes through if reading storage throws", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });
  chrome.storage.local.get = async () => {
    throw new Error("Storage unavailable.");
  };

  assert.deepEqual(plain(await auth({ ...challenge("a"), isProxy: false })), {});
});

test("keyboard shortcut toggles the saved proxy and flags failures on the icon", async () => {
  const { chrome } = loadBackground({ local: { disclaimerAccepted: true, proxy } });
  const [{ listener }] = chrome.commands.onCommand.listeners;

  await listener("toggle-proxy");
  assert.equal(chrome.storage.local.data.active, true);
  await listener("toggle-proxy");
  assert.equal(chrome.storage.local.data.active, false);
  await listener("something-else");
  assert.equal(chrome.storage.local.data.active, false);

  const empty = loadBackground({ local: { disclaimerAccepted: true } });
  await empty.chrome.commands.onCommand.listeners[0].listener("toggle-proxy");
  assert.deepEqual(empty.chrome.calls, []);

  const broken = loadBackground({ local: { disclaimerAccepted: true, proxy }, setError: "Not allowed." });
  await broken.chrome.commands.onCommand.listeners[0].listener("toggle-proxy");
  assert.equal(broken.chrome.action.badge.at(-1), "!");
  assert.equal(broken.chrome.action.title.at(-1), "Not allowed.");
});

test("update imports the proxy that was in use from the old profile storage", async () => {
  const profile = { id: "p1", name: "Work", scheme: "https", host: "old.example.com", port: 443, username: "me" };
  const { chrome } = loadBackground({
    local: {
      disclaimerAccepted: true,
      active: true,
      proxyProfiles: [profile],
      selectedProfileId: "p1",
      activeProfileId: "p1",
      activeProxy: profile,
      profilePasswords: { p1: "old-secret" },
      schemaVersion: 1,
    },
  });

  await chrome.runtime.onInstalled.listeners[0].listener();

  assert.deepEqual(plain(chrome.storage.local.data.proxy), {
    scheme: "https",
    host: "old.example.com",
    port: 443,
    username: "me",
    password: "old-secret",
  });
  assert.equal(chrome.storage.local.data.active, true);
  assert.equal(chrome.storage.local.data.proxyProfiles, undefined);
  assert.equal(chrome.storage.local.data.profilePasswords, undefined);
  assert.equal(chrome.storage.local.data.schemaVersion, undefined);
  assert.equal(chrome.storage.local.data.disclaimerAccepted, true);
  assert.equal(chrome.calls[0].details.value.rules.singleProxy.host, "old.example.com");
});

test("update never pairs the connected proxy with another profile's password", async () => {
  const connected = { scheme: "http", host: "connected.example.com", port: 8080, username: "me" };
  const { chrome } = loadBackground({
    local: {
      active: true,
      activeProxy: connected,
      activeProfileId: "",
      selectedProfileId: "other",
      profilePasswords: { other: "other-secret" },
    },
  });

  await chrome.runtime.onInstalled.listeners[0].listener();

  assert.equal(chrome.storage.local.data.proxy, undefined);
  assert.equal(chrome.storage.local.data.active, false);
});

test("update drops old proxies it cannot carry over and turns them off", async () => {
  const socks = { scheme: "socks5", host: "127.0.0.1", port: 1080, username: "" };
  const noPassword = { scheme: "http", host: "x.example.com", port: 80, username: "me" };
  const badPorts = [0, 70000, "abc", undefined].map((port) => ({ scheme: "http", host: "x.example.com", port }));
  const badHost = { scheme: "http", host: "bad host/path", port: 8080 };

  for (const activeProxy of [socks, noPassword, ...badPorts, badHost]) {
    const { chrome } = loadBackground({ local: { active: true, activeProxy, proxyProfile: activeProxy } });
    await chrome.runtime.onInstalled.listeners[0].listener();

    assert.equal(chrome.storage.local.data.proxy, undefined);
    assert.equal(chrome.storage.local.data.active, false);
    assert.deepEqual(names(chrome), ["clear"]);
  }
});

test("update preserves an already-migrated active proxy even if old keys remain", async () => {
  const { chrome } = loadBackground({ local: { disclaimerAccepted: true, active: true, proxy, schemaVersion: 1 } });

  await chrome.runtime.onInstalled.listeners[0].listener();

  assert.equal(chrome.storage.local.data.active, true);
  assert.deepEqual(plain(chrome.storage.local.data.proxy), proxy);
  assert.equal(chrome.storage.local.data.schemaVersion, undefined);
});

test("a different host on the same port never receives credentials", async () => {
  const { auth } = loadBackground({ local: { active: true, proxy } });
  assert.deepEqual(plain(await auth({ ...challenge("x"), challenger: { host: "192.0.2.2", port: 8080 } })), {});
});

test("failed disconnect keeps the active state and reports the error", async () => {
  const { chrome, send } = loadBackground({ local: { active: true, proxy } });
  chrome.proxy.settings.clear = (_, done) => {
    chrome.runtime.lastError = { message: "Clear failed" };
    done();
    chrome.runtime.lastError = null;
  };
  const result = await send({ command: "disconnect" });
  assert.equal(result.ok, false);
  assert.equal(result.status.active, true);
});

test("failed switch restores the previous proxy and ignores stale clear events", async () => {
  const { chrome, send } = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
  const set = chrome.proxy.settings.set;
  chrome.proxy.settings.set = (details, done) => {
    chrome.proxy.settings.set = set;
    chrome.runtime.lastError = { message: "Apply failed" };
    done();
    chrome.runtime.lastError = null;
  };
  const result = await send({ command: "connect", input: "new.example:8080" });
  assert.equal(result.ok, false);
  assert.equal(result.status.active, true);
  assert.equal(result.status.label, "http://proxy.example.com:8080");
  await chrome.proxy.settings.onChange.listeners[0].listener({ levelOfControl: "controllable_by_this_extension" });
  assert.equal(chrome.storage.local.data.active, true);
});

test("missing settings value cannot authorize a proxy", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });
  chrome.proxy.settings.get = (_, done) => done({ levelOfControl: "controlled_by_this_extension" });
  assert.deepEqual(plain(await auth(challenge("missing"))), {});
});

test("unresponsive optional Chrome APIs do not block the popup", async () => {
  const { chrome, send } = loadBackground();
  chrome.commands.getAll = () => {};
  chrome.extension.isAllowedIncognitoAccess = () => {};
  const result = await send({ command: "getStatus" });
  assert.equal(result.ok, true);
  assert.equal(result.status.shortcut, "");
});

test("parallel challenges share only the in-flight ownership check and expire retry counters", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1 });
  const { auth, chrome } = loadBackground({ local: { active: true, proxy } });
  const reads = t.mock.method(chrome.storage.local, "get");
  const wave = await Promise.all(Array.from({ length: 4097 }, (_, i) => auth(challenge(String(i)))));
  assert.equal(wave.filter((r) => r.authCredentials).length, 4096);
  assert.equal(wave.filter((r) => r.cancel).length, 1);
  assert.equal(reads.mock.callCount(), 1);
  assert.equal(chrome.calls.length, 1);
  t.mock.timers.tick(120001);
  assert.ok((await auth(challenge("next"))).authCredentials);
  chrome.proxy.levelOfControl = "controlled_by_other_extensions";
  assert.deepEqual(plain(await auth(challenge("lost"))), {});
  assert.deepEqual(names(chrome), ["get", "get", "get"]);
});

test("a late challenge cannot supply credentials after disconnect", async () => {
  const { auth, chrome, send } = loadBackground({ local: { active: true, proxy } });
  let finish;
  const get = chrome.proxy.settings.get;
  chrome.proxy.settings.get = (details, callback) =>
    get(details, (settings) => {
      finish = () => callback(settings);
    });
  const pending = auth(challenge("stale"));
  await new Promise((resolve) => setImmediate(resolve));
  await send({ command: "disconnect" });
  finish();
  assert.ok((await pending).cancel);
  assert.deepEqual(chrome.storage.session.data, {});
});

test("forget during authentication cannot leave a delayed credential fingerprint", async () => {
  const { auth, chrome, send } = loadBackground({ local: { active: true, proxy } });
  const session = chrome.storage.session;
  const get = session.get;
  let release;
  session.get = (key) =>
    key === null
      ? get(null)
      : new Promise((resolve) => {
          release = () => resolve({});
        });
  const pending = auth(challenge("forget"));
  await new Promise((resolve) => setImmediate(resolve));
  const forgotten = send({ command: "forget" });
  await new Promise((resolve) => setImmediate(resolve));
  release();
  await pending;
  assert.equal((await forgotten).ok, true);
  assert.equal(chrome.storage.local.data.proxy, undefined);
  assert.ok(Object.values(session.data).every((entry) => entry === true));
});

test("a burst of distinct requests cannot evict each other's retry limits", async () => {
  const { auth, chrome } = loadBackground({ local: { active: true, proxy } });
  const wave = () => Promise.all(Array.from({ length: 512 }, (_, i) => auth(challenge(String(i)))));
  for (let n = 0; n < 2; n++) assert.equal((await wave()).filter((r) => r.authCredentials).length, 512);
  assert.equal((await wave()).filter((r) => r.authCredentials).length, 0);
  assert.equal(chrome.storage.local.data.active, false);
});

test("a storage failure during auth shutdown cannot wedge later requests", async () => {
  const { auth, chrome } = loadBackground({ local: { active: true, proxy } });
  await auth(challenge("a"));
  await auth(challenge("a"));
  const get = chrome.storage.local.get;
  chrome.storage.local.get = async () => {
    throw new Error("unavailable");
  };
  assert.equal((await auth(challenge("a"))).cancel, true);
  chrome.storage.local.get = get;
  assert.ok((await auth(challenge("b"))).authCredentials);
});

test("a first rejected login can be corrected, but prior or concurrent logins stay protected", async () => {
  for (const prior of ["none", "same-worker", "previous-worker"]) {
    const local = { active: true, proxy, disclaimerAccepted: true };
    let worker = loadBackground({ local });
    if (prior !== "none") await worker.auth(challenge("accepted"));
    if (prior === "previous-worker") worker = loadBackground({ local, session: worker.chrome.storage.session.data });
    await worker.auth(challenge("failed"));
    await worker.auth(challenge("failed"));
    assert.ok((await worker.auth(challenge("failed"))).cancel);
    const result = await worker.send({ command: "connect", input: "user:corrected@proxy.example.com:8080" });
    assert.equal(result.ok, prior === "none", prior);
  }
});

test("remember a potentially cached login across worker restarts, including after forget", async () => {
  const { auth, chrome, send } = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
  assert.ok((await auth(challenge("r"))).authCredentials);
  const result = await send({ command: "connect", input: "new:demo@proxy.example.com:8080" });
  assert.equal(result.ok, false);
  assert.equal(result.status.active, true);
  assert.match(result.error, /restart/i);
  await send({ command: "forget" });
  assert.doesNotMatch(JSON.stringify(chrome.storage.session.data), /secret|proxy\.example/);
  const worker = loadBackground({ local: chrome.storage.local.data, session: chrome.storage.session.data });
  assert.equal((await worker.send({ command: "connect", input: "proxy.example.com:8080" })).ok, false);
  assert.equal((await worker.send({ command: "connect", input: "different.example:8080" })).ok, true);
});

test("only a failed navigation through the newly selected server restores the previous proxy", async () => {
  const { chrome, send } = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
  await send({ command: "connect", input: "new.example:8080" });
  const event = (name, requestId, error) => chrome.webRequest[name].listeners[0].listener({ requestId, error });
  await event("onErrorOccurred", "old", "net::ERR_PROXY_CONNECTION_FAILED");
  await event("onBeforeRequest", "a");
  await event("onErrorOccurred", "a", "net::ERR_TUNNEL_CONNECTION_FAILED");
  assert.equal(chrome.storage.local.data.proxy.host, "new.example");
  for (const details of [
    { requestId: "local", url: "http://localhost:3000/" },
    { requestId: "lan", url: "http://intranet/" },
    { requestId: "cached", url: "https://example.test/", fromCache: true },
  ]) {
    chrome.webRequest.onBeforeRequest.listeners[0].listener(details);
    chrome.webRequest.onCompleted.listeners[0].listener({ ...details, statusCode: 200 });
  }
  await event("onBeforeRequest", "b");
  await event("onErrorOccurred", "b", "net::ERR_PROXY_CONNECTION_FAILED");
  assert.equal(chrome.storage.local.data.proxy.host, proxy.host);
  assert.equal(chrome.storage.local.data.active, true);
  assert.equal(chrome.webRequest.onBeforeRequest.listeners.length, 0);
  const open = () => send({ command: "getStatus", opened: true });
  assert.match((await open()).status.error, /restored/);
  assert.equal(chrome.action.badge.at(-1), "");
  assert.equal((await open()).status.error, "");
});

test("500 queued toggles update the toolbar once per transition", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true } });
  const results = await Promise.all(
    Array.from({ length: 500 }, (_, i) =>
      send(i % 2 ? { command: "disconnect" } : { command: "connect", input: "proxy.example:8080" }),
    ),
  );
  assert.ok(results.every((r, i) => r.ok && r.status.active === (i % 2 === 0)));
  assert.equal(chrome.action.icons.length, 500);
});
