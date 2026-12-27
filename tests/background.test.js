const assert = require("node:assert/strict");
const test = require("node:test");

const { loadBackground } = require("./helpers/load-extension-scripts.js");

const plain = (value) => JSON.parse(JSON.stringify(value));
const names = (chrome) => chrome.calls.map((call) => call.name);
const proxy = { scheme: "http", host: "proxy.example.com", port: 8080, username: "user", password: "secret" };
const challenge = (requestId, port = 8080) => ({ requestId, isProxy: true, challenger: { host: proxy.host, port } });

async function navigate(chrome, requestId, error) {
  const event = (name, details) => chrome.webRequest[name].listeners[0].listener({ requestId, ...details });
  await event("onBeforeRequest", { url: "https://site.test/" });
  if (error) await event("onErrorOccurred", { error });
  else await event("onCompleted", { statusCode: 200 });
}

test("connect parses the pasted proxy, applies it and remembers it", async () => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true } });

  const response = await send({
    command: "connect",
    input: "http://user:secret@proxy.example.com:8080",
  });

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
  assert.deepEqual(names(chrome), ["clear", "clear"]);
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
  assert.equal(chrome.storage.local.data.regularOnly, false);
  assert.deepEqual(
    chrome.calls.slice(-3).map((c) => [c.name, c.details.scope]),
    [
      ["set", "regular"],
      ["clear", "regular_only"],
      ["get", undefined],
    ],
  );

  // Switching back to authed uses regular_only again, and disconnect clears both scopes.
  await send({ command: "connect", input: "http://user:secret@proxy.example.com:8080" });
  assert.deepEqual(
    chrome.calls.slice(-3).map((c) => [c.name, c.details.scope]),
    [
      ["set", "regular_only"],
      ["clear", "regular"],
      ["get", undefined],
    ],
  );
  await send({ command: "disconnect" });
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
    canRestoreLogin: false,
    profiles: ["http://proxy.example.com:8080"],
    health: "off",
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
  assert.deepEqual(names(chrome), ["set", "get", "clear", "clear", "set", "get"]);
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
  assert.deepEqual(names(chrome), ["get", "clear", "clear"]);
  assert.equal(chrome.action.icons.at(-1), "icons/icon16-off.png");
  assert.equal(chrome.action.badge.at(-1), "!");

  // Our own clear fires the event again; nothing more happens while the proxy is off.
  await onChange({ levelOfControl: "controllable_by_this_extension" });
  assert.deepEqual(names(chrome), ["get", "clear", "clear"]);
});

test("proxy auth does nothing while the proxy is off or has no credentials", async () => {
  const off = loadBackground({ local: { active: false, proxy } });
  assert.deepEqual(plain(await off.auth(challenge("a"))), {});

  const open = loadBackground({ local: { active: true, proxy: { ...proxy, username: "", password: "" } } });
  assert.deepEqual(plain(await open.auth(challenge("a"))), {});
});

test("a rejected login blocks retries but never drops the configured route", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });
  assert.ok((await auth(challenge("r"))).authCredentials);
  assert.ok((await auth(challenge("r"))).authCredentials);
  assert.deepEqual(plain(await auth(challenge("r"))), { cancel: true });
  assert.equal(chrome.storage.local.data.active, true);
  assert.equal(chrome.storage.local.data.health, "blocked");
  assert.match(chrome.storage.local.data.lastError, /authentication failed/i);
  assert.equal(chrome.action.badge.at(-1), "!");
  assert.equal(names(chrome).includes("clear"), false);
  assert.deepEqual(plain(await auth(challenge("other"))), { cancel: true });
});

test("rejected concurrent first attempts allow correction only after all were rejected", async () => {
  const { auth, send } = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
  const correction = () => send({ command: "connect", input: "user:corrected@proxy.example.com:8080" });
  for (const id of ["a", "b", "c"]) {
    await auth(challenge(id));
    await auth(challenge(id));
  }
  assert.ok((await auth(challenge("a"))).cancel);
  assert.equal((await correction()).ok, false);
  assert.ok((await auth(challenge("b"))).cancel);
  assert.ok((await auth(challenge("c"))).cancel);
  assert.equal((await correction()).ok, true);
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
  assert.deepEqual(names(on.chrome), ["set", "clear", "get"]);
  assert.equal(on.chrome.storage.local.data.lastError, "");
  assert.equal(on.chrome.action.icons.at(-1), "icons/icon16-on.png");

  const off = loadBackground({ local: { active: false, proxy } });
  await off.fire("runtime.onStartup");
  assert.deepEqual(names(off.chrome), ["clear", "clear"]);
  assert.equal(off.chrome.action.icons.at(-1), "icons/icon16-off.png");
});

test("storage errors cancel proxy auth without interfering with website logins", async () => {
  const { chrome, auth } = loadBackground({ local: { active: true, proxy } });
  chrome.storage.local.get = async () => {
    throw new Error("Storage unavailable.");
  };

  assert.deepEqual(plain(await auth({ ...challenge("a"), isProxy: false })), {});
  assert.ok((await auth(challenge("proxy"))).cancel);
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

test("3.x migration retains distinct valid profiles and their own logins, preferring the active endpoint", async () => {
  const active = { ...proxy, id: "a", password: undefined };
  const selected = { ...active, id: "b", port: 3128 };
  const profiles = [
    { ...active, id: "duplicate", host: proxy.host.toUpperCase() },
    selected,
    active,
    null,
    { ...active, id: "open", username: "", host: "open.test" },
    { ...active, id: "missing", host: "no-password.test" },
    { ...active, id: "unsupported", scheme: "socks5", username: "" },
  ];
  const local = {
    active: true,
    disclaimerAccepted: true,
    activeProxy: active,
    activeProfileId: "a",
    selectedProfileId: "b",
    proxyProfiles: profiles,
    profilePasswords: { a: "first", b: "second", duplicate: "other" },
  };
  const { chrome, send, fire } = loadBackground({ local });
  const write = chrome.storage.local.set;
  chrome.storage.local.set = async () => {
    throw new Error("storage unavailable");
  };
  await assert.rejects(fire("runtime.onInstalled"), /storage unavailable/);
  assert.equal(chrome.storage.local.data.proxyProfiles, profiles);
  chrome.storage.local.set = write;
  await fire("runtime.onInstalled");
  await fire("runtime.onInstalled");
  const { status } = await send({ command: "getStatus" });
  assert.deepEqual(plain(status.profiles), [
    "http://proxy.example.com:8080",
    "http://proxy.example.com:3128",
    "http://open.test:8080",
  ]);
  assert.equal(status.active, true);
  assert.equal(chrome.storage.local.data.proxy.password, "first");
  assert.equal(chrome.storage.local.data.otherProxies[0].password, "second");
  assert.equal(chrome.storage.local.data.otherProxies[1].password, "");
  assert.equal(chrome.storage.local.data.profilePasswords, undefined);
  const invalid = loadBackground({ local: { ...local, activeProxy: { ...active, host: "changed.test" } } });
  await invalid.fire("runtime.onInstalled");
  assert.equal(invalid.chrome.storage.local.data.active, false);
  assert.equal(invalid.chrome.storage.local.data.proxy.port, 3128);
  assert.equal(invalid.chrome.storage.local.data.proxy.password, "second");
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
    assert.deepEqual(names(chrome), ["clear", "clear"]);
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
  assert.equal(reads.mock.callCount(), 2); // One snapshot and one cache marker lookup for the entire burst.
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
  assert.equal(chrome.storage.local.data.health, "blocked");
  assert.equal(chrome.storage.local.data.active, true);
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
  const event = (name, requestId, error) => chrome.webRequest[name].listeners[0].listener({ requestId, error });
  await event("onBeforeRequest", "initial");
  await chrome.webRequest.onCompleted.listeners[0].listener({ requestId: "initial", statusCode: 200 });
  await send({ command: "connect", input: "intermediate.example:8080" });
  await send({ command: "connect", input: "new.example:8080" });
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
  assert.equal(chrome.webRequest.onBeforeRequest.listeners.length, 1);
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

test("a failed disconnect write or final clear leaves the route and the saved state intact", async () => {
  for (const failure of ["write", "clear"]) {
    const { chrome, send } = loadBackground({
      local: { active: true, proxy, health: "ok", lastError: "", disclaimerAccepted: true },
    });
    if (failure === "write") {
      chrome.storage.local.set = async () => {
        throw new Error("Write failed");
      };
    } else {
      const clear = chrome.proxy.settings.clear;
      chrome.proxy.settings.clear = (details, done) => {
        if (details.scope !== "regular") return clear(details, done);
        chrome.runtime.lastError = { message: "Clear failed" };
        done();
        chrome.runtime.lastError = null;
      };
    }
    const result = await send({ command: "disconnect" });
    assert.equal(result.ok, false);
    assert.equal(result.status.active, true);
    assert.equal(result.status.health, "ok");
    assert.equal(chrome.storage.local.data.active, true);
    if (failure === "write") assert.equal(names(chrome).includes("clear"), false);
    assert.equal((await send({ command: "getStatus" })).status.active, true);
  }
});

test("a failed profile write restores the old server and leaves no provisional login", async () => {
  const { chrome, send } = loadBackground({ local: { active: true, proxy, health: "ok", disclaimerAccepted: true } });
  const write = chrome.storage.local.set;
  chrome.storage.local.set = async (values) => {
    if (values.proxy) throw new Error("Write failed");
    await write(values);
  };
  const failed = await send({ command: "connect", input: "demo:test@other.test:8080" });
  assert.equal(failed.ok, false);
  assert.equal(failed.status.label, "http://proxy.example.com:8080");
  assert.equal(failed.status.active, true);
  assert.deepEqual(plain(failed.status.profiles), ["http://proxy.example.com:8080"]);
  assert.doesNotMatch(JSON.stringify(chrome.storage.local.data), /demo:test|other\.test/);
  assert.deepEqual(chrome.storage.session.data, {});
});

test("an expired 4.3 session login requires new input but does not restore direct access", async () => {
  const { chrome, auth, send, fire } = loadBackground({
    local: {
      disclaimerAccepted: true,
      active: true,
      proxy: { scheme: "http", host: proxy.host, port: proxy.port, sessionKey: "login:old" },
    },
    incognitoAllowed: false,
  });
  assert.doesNotMatch(JSON.stringify(chrome.storage.local.data), /user|demo/);
  await chrome.storage.session.clear();
  await fire("runtime.onStartup");
  const { status } = await send({ command: "getStatus" });
  assert.equal(status.health, "blocked");
  assert.equal(status.input, "");
  assert.equal(status.active, true);
  assert.equal(status.incognitoNotice, true);
  assert.match(status.error, /Session ended/);
  assert.ok((await auth(challenge("expired"))).cancel);
  assert.ok((await send({ command: "connect", input: "user:demo@proxy.example.com:8080" })).ok);
  assert.ok((await auth(challenge("new"))).authCredentials);
});

test("Forget removes all credentials but only a new browser session expires the cache warning", async () => {
  const { chrome, send, auth, fire } = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
  await auth(challenge("used"));
  await send({ command: "forget" });
  await chrome.runtime.onInstalled.listeners[0].listener({ reason: "update" });
  assert.deepEqual(chrome.storage.session.data, {});
  const connect = () => send({ command: "connect", input: "proxy.example.com:8080" });
  assert.equal((await connect()).ok, false);
  await fire("runtime.onStartup");
  assert.equal((await connect()).ok, true);
});

test("reload trusts only the unchanged saved login, even for an inactive profile", async () => {
  for (const switchAway of [false, true]) {
    const first = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
    await first.auth(challenge("used"));
    if (switchAway) await first.send({ command: "connect", input: "other.test:8080" });
    const next = loadBackground({ local: first.chrome.storage.local.data });
    await next.chrome.runtime.onInstalled.listeners[0].listener({ reason: "update" });
    assert.equal(next.chrome.storage.local.data.health, "pending");
    const connect = (input) => next.send({ command: "connect", input });
    assert.equal((await connect("user:changed@proxy.example.com:8080")).ok, false);
    assert.equal((await connect("proxy.example.com:8080")).ok, false);
    assert.equal((await connect("user:secret@proxy.example.com:8080")).ok, true);
    assert.ok((await next.auth(challenge("updated"))).authCredentials);
    assert.equal((await connect("other:secret@proxy.example.com:8080")).ok, false);
    await next.send({ command: "forget" });
    assert.equal((await connect("user:secret@proxy.example.com:8080")).ok, false);
  }
});

test("4.3 session-only cache marker asks for a restart up front and never assumes a pasted login matches", async () => {
  const first = loadBackground({ local: { active: true, proxy, disclaimerAccepted: true } });
  await first.auth(challenge("used"));
  const sessionOnly = { scheme: "http", host: proxy.host, port: 8080, sessionKey: "login:legacy" };
  const updated = loadBackground({ local: { ...first.chrome.storage.local.data, proxy: sessionOnly } });
  await updated.chrome.runtime.onInstalled.listeners[0].listener({ reason: "update" });
  assert.match(updated.chrome.storage.local.data.lastError, /restart/i);
  const msg = { command: "connect", input: "user:secret@proxy.example.com:8080" };
  assert.equal((await updated.send(msg)).ok, false);
  await updated.fire("runtime.onStartup");
  assert.equal((await updated.send(msg)).ok, true);
});

test("a rejected login replacement can be undone after worker restart without sending the old password automatically", async () => {
  const first = loadBackground({ local: { disclaimerAccepted: true, proxy } });
  const msg = { command: "connect", input: "user:typo@proxy.example.com:8080" };
  const { status } = await first.send(msg);
  assert.equal(status.canRestoreLogin, true);
  assert.doesNotMatch(JSON.stringify(status), /secret/);
  for (let i = 0; i < 3; i++) await first.auth(challenge("wrong"));
  const next = loadBackground({ local: first.chrome.storage.local.data, session: first.chrome.storage.session.data });
  assert.ok((await next.auth(challenge("blocked"))).cancel);
  assert.equal((await next.send({ command: "restoreLogin", id: "http://other.test:8080" })).ok, false);
  const restored = await next.send({ command: "restoreLogin", id: status.label });
  assert.equal(restored.ok, true);
  assert.equal(restored.status.active, true);
  assert.equal(restored.status.canRestoreLogin, false);
  assert.equal((await next.auth(challenge("restored"))).authCredentials.password, proxy.password);
  assert.doesNotMatch(JSON.stringify(next.chrome.storage.local.data), /typo/);
});

test("an unconfirmed replacement follows its endpoint, can be undone offline and is removed by Forget", async () => {
  const { send, chrome } = loadBackground({ local: { disclaimerAccepted: true, proxy } });
  const { status } = await send({ command: "connect", input: "user:typo@proxy.example.com:8080" });
  await send({ command: "connect", input: "user:second@proxy.example.com:8080" });
  await send({ command: "disconnect" });
  const restored = await send({ command: "restoreLogin", id: status.label });
  assert.equal(restored.ok, true);
  assert.equal(restored.status.active, false);
  assert.equal(chrome.storage.local.data.proxy.password, proxy.password);
  await send({ command: "connect", input: "user:typo@proxy.example.com:8080" });
  await send({ command: "connect", input: "other.test:8080" });
  assert.equal((await send({ command: "restoreLogin", id: status.label })).ok, false);
  await send({ command: "selectProxy", id: status.label });
  assert.equal((await send({ command: "getStatus" })).status.canRestoreLogin, true);
  await send({ command: "forgetSelected", id: status.label });
  assert.doesNotMatch(JSON.stringify(chrome.storage.local.data), /typo|secret/);
});

test("immediate repeat switches keep the verified fallback until a different server succeeds", async () => {
  const { send, chrome } = loadBackground({ local: { disclaimerAccepted: true, proxy, active: true, health: "ok" } });
  const fail = async (id) => {
    await send({ command: "connect", input: "down.test:8080" });
    await navigate(chrome, id, "net::ERR_PROXY_CONNECTION_FAILED");
    return chrome.storage.local.data.proxy.host;
  };
  assert.equal(await fail("one"), proxy.host);
  assert.equal(await fail("two"), proxy.host);
  await send({ command: "connect", input: "working.test:1234" });
  await navigate(chrome, "good");
  assert.equal(await fail("three"), "working.test");
  await send({ command: "disconnect" });
  assert.equal(await fail("four"), "down.test");
});

test("profiles persist once per endpoint, reuse the 4.x proxy and switch while off without applying settings", async () => {
  const { send, chrome } = loadBackground({ local: { disclaimerAccepted: true, proxy } });
  const first = "http://proxy.example.com:8080";
  const second = "https://other.test:443";
  const added = await send({ command: "connect", input: "https://demo:test@other.test:443" });
  assert.deepEqual(plain(added.status.profiles), [second, first]);
  assert.deepEqual(plain(chrome.storage.local.data.otherProxies), [proxy]);
  const updated = await send({ command: "connect", input: "https://demo:changed@OTHER.test:443" });
  assert.deepEqual(plain(updated.status.profiles), [second, first]);
  assert.equal(updated.status.canRestoreLogin, true);
  await navigate(chrome, "verified");
  assert.equal((await send({ command: "getStatus" })).status.canRestoreLogin, false);
  assert.doesNotMatch(JSON.stringify(chrome.storage.local.data), /"password":"test"/);
  await send({ command: "disconnect" });
  const restarted = loadBackground({ local: chrome.storage.local.data });
  const selected = await restarted.send({ command: "selectProxy", id: first });
  assert.equal(selected.status.active, false);
  assert.equal(selected.status.input, "http://user:secret@proxy.example.com:8080");
  assert.deepEqual(restarted.chrome.calls, []);
  await restarted.chrome.commands.onCommand.listeners[0].listener("toggle-proxy");
  assert.equal((await restarted.auth(challenge("first"))).authCredentials.password, proxy.password);
  const switched = await restarted.send({ command: "selectProxy", id: second });
  assert.equal(switched.status.active, true);
  assert.equal(switched.status.label, second);
  assert.equal((await restarted.auth(challenge("inactive"))).authCredentials, undefined);
  assert.equal(
    (await restarted.auth({ ...challenge("second"), challenger: { host: "other.test", port: 443 } })).authCredentials
      .password,
    "changed",
  );
});

test("deleting the selected proxy cancels recovery and cannot delete a different selection", async () => {
  const { send, chrome, auth } = loadBackground({
    local: { disclaimerAccepted: true, active: true, proxy, health: "ok" },
  });
  const { status } = await send({ command: "connect", input: "demo:test@other.test:8080" });
  const [current, previous] = status.profiles;
  assert.equal((await send({ command: "forgetSelected", id: previous })).ok, false);
  assert.equal((await send({ command: "selectProxy", id: "http://unknown.test:123" })).ok, false);
  assert.equal(chrome.storage.local.data.active, true);
  await auth({ ...challenge("other"), challenger: { host: "other.test", port: 8080 } });
  const removed = await send({ command: "forgetSelected", id: current });
  assert.equal(removed.status.active, false);
  assert.deepEqual(plain(removed.status.profiles), [previous]);
  assert.deepEqual(plain(chrome.storage.local.data.proxy), proxy);
  assert.doesNotMatch(JSON.stringify(chrome.storage.local.data), /demo|other\.test/);
  assert.deepEqual(chrome.storage.session.data, {});
  const last = await send({ command: "forgetSelected", id: previous });
  assert.deepEqual(plain(last.status.profiles), []);
  assert.equal(chrome.storage.local.data.proxy, undefined);
});

test("IPv6 challenge matches the same literal with or without URL brackets", async () => {
  const { send, chrome, auth } = loadBackground({ local: { disclaimerAccepted: true } });
  await send({ command: "connect", input: "demo:test@[2001:db8::1]:8080" });
  assert.equal(chrome.calls[0].details.value.rules.singleProxy.host, "2001:db8::1");
  for (const host of ["2001:db8::1", "[2001:db8::1]", "[2001:db8::2]"]) {
    const answer = await auth({ ...challenge(host), challenger: { host, port: 8080 } });
    assert.equal(Boolean(answer.authCredentials), !host.endsWith("2]"));
  }
});

test("switch rollback is bounded and ignores incognito requests outside the route", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { chrome, send } = loadBackground({
    local: { active: true, health: "ok", proxy, disclaimerAccepted: true },
    incognitoAllowed: false,
  });
  await send({ command: "connect", input: "demo:test@other.test:8080" });
  const fail = async (requestId, incognito) => {
    chrome.webRequest.onBeforeRequest.listeners[0].listener({ requestId });
    await chrome.webRequest.onErrorOccurred.listeners[0].listener({
      requestId,
      error: "net::ERR_PROXY_CONNECTION_FAILED",
      incognito,
    });
  };
  await fail("private", true);
  assert.equal(chrome.storage.local.data.health, "pending");
  t.mock.timers.tick(25001);
  await fail("late", false);
  assert.equal(chrome.storage.local.data.health, "suspect");
  assert.equal(chrome.storage.local.data.proxy.host, "other.test");
});

test("a rejected login during a switch restores the verified saved login", async () => {
  const { chrome, send, auth } = loadBackground({ local: { disclaimerAccepted: true } });
  await send({ command: "connect", input: "demo:original@proxy.example.com:8080" });
  chrome.webRequest.onBeforeRequest.listeners[0].listener({ requestId: "old" });
  await chrome.webRequest.onCompleted.listeners[0].listener({ requestId: "old", statusCode: 200 });
  await send({ command: "connect", input: "demo:wrong@proxy.example.com:9090" });
  for (let n = 0; n < 3; n++) await auth(challenge("fail", 9090));
  const { status } = await send({ command: "getStatus", opened: true });
  assert.equal(status.label, "http://proxy.example.com:8080");
  assert.deepEqual(plain(status.profiles), ["http://proxy.example.com:8080", "http://proxy.example.com:9090"]);
  assert.equal(chrome.storage.local.data.proxy.password, "original");
  assert.equal((await auth(challenge("restored"))).authCredentials.password, "original");
  assert.match(status.error, /restored/);
  chrome.webRequest.onBeforeRequest.listeners[0].listener({ requestId: "new" });
  await chrome.webRequest.onCompleted.listeners[0].listener({ requestId: "new", statusCode: 200 });
  assert.equal((await send({ command: "getStatus", opened: true })).status.error, "");
});

test("main-frame listeners stay stable without reading storage or settings on known-off navigations", async (t) => {
  const { chrome, send } = loadBackground({ local: { disclaimerAccepted: true } });
  await send({ command: "getStatus" });
  const reads = t.mock.method(chrome.storage.local, "get");
  for (let i = 0; i < 5; i++) {
    await send({ command: "connect", input: "proxy.test:8080" });
    await send({ command: "connect", input: "other.test:8080" });
    await send({ command: "disconnect" });
  }
  for (const name of ["onBeforeRequest", "onCompleted", "onErrorOccurred"]) {
    const { listeners } = chrome.webRequest[name];
    assert.equal(listeners.length, 1);
    assert.deepEqual(plain(listeners[0].filter.types), ["main_frame"]);
  }
  const count = reads.mock.callCount();
  const calls = chrome.calls.length;
  for (let i = 0; i < 500; i++) {
    chrome.webRequest.onBeforeRequest.listeners[0].listener({ requestId: String(i), url: "https://site.test" });
    await chrome.webRequest.onCompleted.listeners[0].listener({ requestId: String(i), statusCode: 200 });
  }
  assert.equal(reads.mock.callCount(), count);
  assert.equal(chrome.calls.length, calls);
});

test("a popup status refresh shows the live route but never clears a mismatched owned proxy", async () => {
  const { chrome, send } = loadBackground({ local: { active: true, proxy, health: "ok" } });
  chrome.proxy.settings.set(
    { scope: "regular", value: { mode: "fixed_servers", rules: { singleProxy: { host: "::1", port: 3128 } } } },
    () => {},
  );
  const live = await send({ command: "getStatus" });
  assert.equal(live.status.active, true);
  assert.equal(live.status.label, "http://[::1]:3128");
  assert.equal(live.status.health, "unreachable");
  assert.ok(!names(chrome).includes("clear"));
  chrome.proxy.levelOfControl = "controlled_by_other_extensions";
  const lost = await send({ command: "getStatus" });
  assert.equal(lost.status.active, false);
  assert.match(lost.status.error, /took over/);
});
