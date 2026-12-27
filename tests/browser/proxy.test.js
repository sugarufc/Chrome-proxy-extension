const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
const { env } = require("node:process");
const { chromium } = require("playwright");
const { startLab } = require("./loopback.js");

test("built ZIP: routing, recovery and browser lifetime", { timeout: 90000 }, async (t) => {
  const lab = await startLab(t);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "proxy-switcher-"));
  const extension = path.join(root, "extension");
  const errors = [];
  let context, popup, page;
  t.after(async () => {
    await context?.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  execFileSync("unzip", ["-q", "dist/proxy-switcher.zip", "-d", extension]);
  async function launch() {
    await context?.close();
    context = await chromium.launchPersistentContext(path.join(root, "profile"), {
      executablePath: env.CHROME_PATH || chromium.executablePath(),
      headless: true,
      args: [
        "--ignore-certificate-errors-spki-list=" + lab.pin,
        "--disable-extensions-except=" + extension,
        "--load-extension=" + extension,
        "--disable-background-networking",
        "--host-resolver-rules=MAP local-audit.invalid 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE [::1], EXCLUDE ::1",
      ],
    });
    context.setDefaultTimeout(5000);
    context.on("console", (msg) => {
      if (msg.type() === "error" && msg.location().url?.startsWith("chrome-extension:")) errors.push("console");
    });
    context.on("weberror", () => errors.push("page"));
    const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
    popup = await context.newPage();
    await popup.setViewportSize({ width: 380, height: 600 });
    await popup.goto(new URL("popup.html", worker.url()).href);
    page = await context.newPage();
  }
  async function send(command, input) {
    return popup.evaluate(
      async (msg) => {
        const { ok, status } = await globalThis.chrome.runtime.sendMessage(msg);
        return { ok, active: status?.active, label: status?.label, health: status?.health, profiles: status?.profiles };
      },
      { command, input },
    );
  }
  async function connect(input) {
    const status = await send("connect", input);
    assert.ok(status.ok && status.active);
  }
  async function visit(url) {
    const response = await page.goto(url);
    assert.equal(response.status(), 200);
    return response.text();
  }
  async function expectNavigationFailure(route, expected) {
    // Chrome can still be navigating to its error page after goto rejects.
    const tab = await context.newPage();
    try {
      await assert.rejects(tab.goto(lab.http + route), expected);
    } finally {
      await tab.close();
    }
  }
  async function reloadExtension() {
    const popupUrl = popup.url();
    await popup.close();
    const management = await context.newPage();
    await management.goto("chrome://extensions/");
    const item = management.locator("extensions-item").filter({ hasText: "Proxy Switcher" });
    await item.waitFor();
    const dev = management.locator("#devMode");
    if (!(await dev.evaluate((el) => el.checked))) await dev.click();
    const workerReady = context.waitForEvent("serviceworker");
    await item.locator("#dev-reload-button").click();
    await workerReady;
    await management.close();
    popup = await context.newPage();
    await popup.setViewportSize({ width: 380, height: 600 });
    await popup.goto(popupUrl);
    await popup.waitForSelector("#proxyInput");
  }
  async function expectHealth(health) {
    await popup.waitForFunction(
      async (wanted) => (await globalThis.chrome.storage.local.get("health")).health === wanted,
      health,
    );
  }

  async function stopBackground() {
    // Test a cold first navigation without relying on a particular idle timeout.
    const cdp = await context.newCDPSession(page);
    const workerUrl = new URL("background.js", popup.url()).href;
    const running = Promise.withResolvers();
    const stopped = Promise.withResolvers();
    cdp.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
      for (const version of versions) {
        if (version.scriptURL !== workerUrl) continue;
        if (version.runningStatus === "running") running.resolve(version.versionId);
        if (version.runningStatus === "stopped") stopped.resolve();
      }
    });
    await cdp.send("ServiceWorker.enable");
    const versionId = await running.promise;
    await cdp.send("ServiceWorker.stopWorker", { versionId });
    await stopped.promise;
    await cdp.detach();
  }

  const open = await lab.proxy();
  const auth = await lab.proxy({ auth: true });
  const secure = await lab.proxy({ auth: true, secure: true });
  await launch();
  t.diagnostic("Chrome " + context.browser().version());
  await popup.check("#disclaimerCheckbox");
  await popup.click("#acceptButton");
  await popup.waitForSelector("#proxyInput");
  for (const url of [lab.http, lab.https]) assert.equal(await visit(url), "direct");

  const before = lab.counters.direct;
  await connect(auth.wrong);
  const tabs = await Promise.all(Array.from({ length: 6 }, () => context.newPage()));
  await Promise.allSettled(tabs.map((tab, i) => tab.goto(lab.http + "/fail" + i, { timeout: 3000 })));
  await expectHealth("blocked");
  await Promise.all(tabs.map((tab) => tab.close()));
  assert.ok(lab.counters.refused >= 3);
  assert.equal((await send("getStatus")).active, true);
  await expectNavigationFailure("/blocked", /net::ERR_(HTTP_RESPONSE_CODE_FAILURE|ABORTED|FAILED)/);
  assert.equal(lab.counters.direct, before);
  await popup.locator("#proxyInput").evaluate((field, input) => {
    const clipboardData = new globalThis.DataTransfer();
    clipboardData.setData("text/plain", input);
    field.dispatchEvent(new globalThis.ClipboardEvent("paste", { clipboardData, cancelable: true }));
  }, auth.input);
  assert.ok((await popup.inputValue("#proxyInput")) === auth.input);
  assert.equal(await popup.locator("#rememberLogin").count(), 0);
  await popup.locator("#proxyInput").press("Enter");
  await expectHealth("pending");
  await popup.waitForFunction(() => !globalThis.document.querySelector("#proxyToggle").disabled);
  assert.ok((await popup.inputValue("#proxyInput")) === auth.input);
  assert.equal(await visit(lab.http), "proxied");
  await expectHealth("ok");
  assert.equal((await send("connect", auth.wrong)).ok, false);
  assert.ok(
    await popup.evaluate(async () => {
      const { proxy } = await globalThis.chrome.storage.local.get("proxy");
      return Boolean(!proxy.sessionKey && proxy.username && proxy.password);
    }),
  );
  await reloadExtension();
  assert.notEqual((await send("getStatus")).health, "blocked");
  assert.equal(await visit(lab.http), "proxied");
  await expectHealth("ok");
  await connect(auth.input);
  assert.equal((await send("connect", auth.wrong)).ok, false);
  await popup.waitForFunction(() => globalThis.document.querySelector("#proxyInput").value.includes("••••••"));
  assert.equal(await popup.isVisible("#profileSelect"), false);
  await popup.fill("#proxyInput", open.input);
  await popup.click("#switchButton");
  await popup.waitForFunction((id) => {
    const select = globalThis.document.querySelector("#profileSelect");
    return !select.disabled && !select.hidden && select.value === id;
  }, open.address);
  assert.equal(await popup.inputValue("#profileSelect"), open.address);
  await popup.selectOption("#profileSelect", auth.address);
  await popup.waitForFunction(
    (label) => globalThis.document.querySelector("#statusText").textContent.includes(label),
    auth.address,
  );
  assert.equal((await send("getStatus")).label, auth.address);
  assert.equal(await visit(lab.http), "proxied");

  const ipv6 = await lab.proxy({ auth: true, ipv6: true });
  for (const target of [ipv6, secure, open]) {
    await connect(target.input);
    if (target === secure) await stopBackground();
    assert.equal(await visit(lab.http), "proxied");
    await expectHealth("ok");
    assert.equal(await visit(lab.https), "proxied");
  }

  await connect(await lab.unavailable());
  const down = await lab.unavailable();
  for (let attempt = 0; attempt < 2; attempt++) {
    await connect(down);
    await expectNavigationFailure("/failed", /net::ERR_PROXY_CONNECTION_FAILED/);
    await popup.waitForFunction(async () => (await globalThis.chrome.storage.local.get("lastError")).lastError);
    assert.equal((await send("getStatus")).label, open.address);
  }
  assert.equal(await visit(lab.http), "proxied");
  await expectHealth("ok");

  // Keep requests in flight throughout the transition, not just before and after it.
  for (const [name, url] of [
    ["HTTP", lab.http],
    ["HTTPS", lab.https],
  ]) {
    assert.equal(await visit(url), "proxied");
    const start = lab.counters.proxied;
    await page.evaluate(() => {
      const state = globalThis;
      state.running = true;
      state.failures = 0;
      state.batch = Promise.all(
        Array.from({ length: 3 }, async (_, i) => {
          for (let n = 0; state.running && n < 5000; n++) {
            try {
              const response = await state.fetch("/load/" + i + "/" + n, { cache: "no-store" });
              if ((await response.text()) !== "proxied") state.failures++;
            } catch {
              state.failures++;
            }
          }
        }),
      );
    });
    await wait(60);
    for (let i = 0; i < 60; i++) await connect(i % 2 ? open.input : auth.input);
    const failed = await page.evaluate(async () => {
      globalThis.running = false;
      await globalThis.batch;
      return globalThis.failures;
    });
    const successful = lab.counters.proxied - start;
    t.diagnostic(
      name +
        ": 60 switches, " +
        successful +
        " proxied, " +
        (lab.counters.direct - before) +
        " direct, " +
        failed +
        " failed",
    );
    assert.ok(successful >= 30);
    assert.equal(lab.counters.direct, before);
    assert.equal(failed, 0);
  }

  await connect(auth.input);
  assert.equal(await visit(lab.http), "proxied");
  await launch();
  const restored = await send("getStatus");
  assert.ok(restored.active && restored.profiles.includes(secure.address));
  assert.equal(restored.profiles.filter((id) => id === auth.address).length, 1);
  assert.equal(await visit(lab.http), "proxied");
  await expectHealth("ok");
  await popup.click("#forgetButton");
  await popup.click("#forgetAll");
  await popup.waitForFunction(() => !globalThis.document.querySelector("#proxyToggle").checked);
  assert.deepEqual((await send("getStatus")).profiles, []);
  assert.equal((await send("connect", auth.address)).ok, false);

  await reloadExtension();
  assert.equal((await send("connect", auth.address)).ok, false);
  assert.equal(await visit(lab.http), "direct");
  await launch();
  await connect(auth.input);
  assert.equal(await visit(lab.https), "proxied");
  await popup.locator("#switchLabel").click();
  await expectHealth("off");
  assert.equal((await send("getStatus")).active, false);
  assert.equal(await visit(lab.https), "direct");
  await launch();
  await popup.waitForSelector("#proxyInput");
  assert.equal((await send("getStatus")).active, false);
  // A fresh browser session allows an edit to this previously working account.
  await connect(auth.wrong);
  await expectNavigationFailure("/typo", /net::ERR_(HTTP_RESPONSE_CODE_FAILURE|ABORTED|FAILED)/);
  await expectHealth("blocked");
  await popup.click("#restoreLogin");
  await expectHealth("pending");
  await popup.waitForSelector("#restoreLogin", { state: "hidden" });
  assert.equal(await visit(lab.http), "proxied");
  await expectHealth("ok");
  assert.equal(
    await popup.evaluate(async () => {
      const { proxy } = await globalThis.chrome.storage.local.get("proxy");
      return !proxy.previousLogin && proxy.password !== "wrong";
    }),
    true,
  );
  await popup.click("#switchLabel");
  await expectHealth("off");
  await popup.waitForSelector("#proxyToggle:enabled", { state: "attached" });
  await popup.click("#switchLabel");
  await expectHealth("pending");
  assert.equal(await visit(lab.http), "proxied");
  await expectHealth("ok");

  // Seed the 3.x layout in the disposable profile and exercise the real onInstalled path.
  await send("forget");
  await popup.evaluate(
    async ([first, second]) => {
      const profiles = [first, second].map((input, index) => {
        const url = new URL(input);
        return {
          id: String(index),
          scheme: url.protocol.slice(0, -1),
          host: url.hostname,
          port: Number(url.port),
          username: url.username,
        };
      });
      await globalThis.chrome.storage.local.set({
        active: true,
        activeProxy: profiles[0],
        activeProfileId: "0",
        selectedProfileId: "1",
        proxyProfiles: profiles,
        profilePasswords: { 1: new URL(second).password },
      });
    },
    [open.input, secure.input],
  );
  await reloadExtension();
  const imported = await send("getStatus");
  assert.deepEqual(imported.profiles, [open.address, secure.address]);
  assert.equal(imported.active, true);
  assert.equal(await visit(lab.http), "proxied");
  await popup.selectOption("#profileSelect", secure.address);
  await popup.waitForFunction(
    (id) => globalThis.document.querySelector("#statusText").textContent.includes(id),
    secure.address,
  );
  assert.equal(await visit(lab.https), "proxied");
  await expectHealth("ok");
  assert.deepEqual(errors, []);
});
