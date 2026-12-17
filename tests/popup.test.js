const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadPopup } = require("./helpers/load-extension-scripts.js");

// Lets pending messages, storage writes and change events finish.
const settle = () => new Promise((resolve) => setImmediate(resolve));
const proxy = { scheme: "http", host: "proxy.example.com", port: 8080, username: "user", password: "secret" };
const challenge = { requestId: "r", isProxy: true, challenger: { host: proxy.host, port: 8080 } };

function flip(toggle, checked) {
  toggle.checked = checked;
  toggle.dispatch("change");
}

test("first open shows the disclaimer and keeps the switch locked until it is accepted", async () => {
  const { chrome, $ } = loadPopup();
  await settle();

  assert.equal($("disclaimerSection").hidden, false);
  assert.equal($("mainSection").hidden, true);
  assert.equal($("switchLabel").hidden, true);
  assert.equal($("proxyToggle").disabled, true);
  assert.equal($("acceptButton").disabled, true);
  assert.match($("versionLabel").textContent, /^Version \d+\.\d+\.\d+$/);
  // The developer link opens in a new tab and gives the site no access to the popup.
  assert.match(
    readFileSync(path.join(__dirname, "..", "popup.html"), "utf8"),
    /<a href="https:\/\/mgmdov\.com" target="_blank" rel="noopener noreferrer"/,
  );

  // Enter does nothing while the switch is locked.
  $("proxyInput").value = "proxy.example.com:8080";
  assert.equal($("proxyInput").dispatch("keydown", { key: "Enter" }).defaultPrevented, false);

  $("disclaimerCheckbox").checked = true;
  $("disclaimerCheckbox").dispatch("change");
  assert.equal($("acceptButton").disabled, false);

  $("acceptButton").dispatch("click");
  await settle();

  assert.equal(chrome.storage.local.data.disclaimerAccepted, true);
  assert.equal(chrome.storage.local.data.active, undefined);
  assert.equal($("disclaimerSection").hidden, true);
  assert.equal($("mainSection").hidden, false);
  assert.equal($("switchLabel").hidden, false);
  assert.equal($("proxyToggle").disabled, false);
});

test("the switch connects the pasted proxy, shows it, and turns it off again", async () => {
  const { chrome, $ } = loadPopup({ local: { disclaimerAccepted: true } });
  await settle();

  $("proxyInput").value = "user:secret@proxy.example.com:8080";
  flip($("proxyToggle"), true);
  assert.equal($("proxyToggle").disabled, true, "locked while the command runs");
  await settle();

  assert.equal(chrome.storage.local.data.active, true);
  assert.equal($("statusText").textContent, "On · http://proxy.example.com:8080");
  assert.match($("statusDot").className, /dot-on/);
  assert.equal($("proxyInput").type, "text");
  assert.equal($("proxyInput").value, "http://user:••••••@proxy.example.com:8080");
  $("revealButton").dispatch("click");
  assert.equal($("proxyInput").type, "text");
  assert.equal($("proxyInput").value, "http://user:secret@proxy.example.com:8080");
  assert.equal($("proxyToggle").checked, true);
  assert.equal($("proxyToggle").disabled, false);

  flip($("proxyToggle"), false);
  await settle();

  assert.equal(chrome.storage.local.data.active, false);
  assert.equal($("statusText").textContent, "Off");
  assert.equal($("proxyInput").value, "http://user:••••••@proxy.example.com:8080");
});

test("invalid input snaps the switch back and explains why until the user types", async () => {
  const { chrome, $ } = loadPopup({ local: { disclaimerAccepted: true } });
  await settle();

  $("proxyInput").value = "socks5://127.0.0.1:1080";
  flip($("proxyToggle"), true);
  await settle();

  assert.equal($("proxyToggle").checked, false);
  assert.equal($("errorMessage").hidden, false);
  assert.match($("errorMessage").textContent, /only HTTP and HTTPS/);
  assert.deepEqual(chrome.calls, []);

  $("proxyInput").dispatch("input");
  assert.equal($("errorMessage").hidden, true);
});

test("Enter in the proxy field turns the proxy on", async () => {
  const { chrome, $ } = loadPopup({ local: { disclaimerAccepted: true } });
  await settle();

  $("proxyInput").value = "proxy.example.com:8080";
  assert.equal($("proxyInput").dispatch("keydown", { key: "Enter" }).defaultPrevented, true);
  await settle();

  assert.equal(chrome.storage.local.data.active, true);
  assert.equal($("proxyToggle").checked, true);
});

test("Forget saved data needs a second click within a few seconds", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { chrome, $ } = loadPopup({ local: { disclaimerAccepted: true, active: true, proxy } });
  await settle();
  const forget = $("forgetButton");

  forget.dispatch("click");
  assert.equal(forget.textContent, "Click again to confirm");
  assert.match(forget.className, /link-danger/);
  t.mock.timers.tick(4_000);
  assert.equal(forget.textContent, "Forget saved data");
  assert.equal(forget.className, "link-button");
  assert.deepEqual(chrome.storage.local.data.proxy, proxy);

  forget.dispatch("click");
  forget.dispatch("click");
  await settle();

  assert.deepEqual({ ...chrome.storage.local.data }, { disclaimerAccepted: true });
  assert.equal(forget.textContent, "Forget saved data");
  assert.equal($("proxyInput").value, "");
  assert.equal($("disclaimerSection").hidden, true);
  assert.equal($("mainSection").hidden, false);
  assert.equal($("switchLabel").hidden, false);
  assert.equal($("proxyToggle").disabled, false);
  assert.equal($("proxyToggle").checked, false);
});

test("the popup follows the background turning the proxy off, without wiping what the user typed", async () => {
  const { $, auth } = loadPopup({ local: { disclaimerAccepted: true, active: true, proxy } });
  await settle();

  assert.equal($("proxyInput").value, "http://user:••••••@proxy.example.com:8080");
  assert.equal($("proxyToggle").checked, true);

  $("proxyInput").value = "new.example.com:9090";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await auth(challenge);
  }
  await settle();

  assert.equal($("proxyToggle").checked, false);
  assert.equal($("statusText").textContent, "Off");
  assert.match($("statusDot").className, /dot-error/);
  assert.match($("errorMessage").textContent, /authentication failed/);
  assert.equal($("proxyInput").value, "new.example.com:9090");
});

test("pressing Enter with invalid input while connected keeps the switch on and preserves the draft", async () => {
  const { chrome, $ } = loadPopup({ local: { disclaimerAccepted: true, active: true, proxy } });
  await settle();

  $("proxyInput").value = "bad-proxy-without-port";
  $("proxyInput").dispatch("keydown", { key: "Enter" });
  await settle();

  assert.equal(chrome.storage.local.data.active, true);
  assert.equal($("proxyToggle").checked, true);
  assert.equal($("statusText").textContent, "On · http://proxy.example.com:8080");
  assert.match($("statusDot").className, /dot-on/);
  assert.equal($("proxyInput").value, "bad-proxy-without-port");
  assert.equal($("errorMessage").hidden, false);
  assert.match($("errorMessage").textContent, /port/);
});

test("a failed Chrome proxy apply immediately turns the status dot red", async () => {
  const { $ } = loadPopup({
    local: { disclaimerAccepted: true },
    levelOfControl: "controlled_by_other_extensions",
  });
  await settle();

  $("proxyInput").value = "proxy.example.com:8080";
  flip($("proxyToggle"), true);
  assert.equal($("forgetButton").disabled, true, "secondary buttons lock while busy");
  await settle();

  assert.equal($("proxyToggle").checked, false);
  assert.equal($("forgetButton").disabled, false);
  assert.match($("statusDot").className, /dot-error/);
  assert.match($("errorMessage").textContent, /Another extension or a policy/);
});

test("error message sits outside the hidden sections so startup and disclaimer errors stay visible", () => {
  const html = readFileSync(path.join(__dirname, "..", "popup.html"), "utf8");
  const errorIndex = html.indexOf('id="errorMessage"');
  const disclaimerIndex = html.indexOf('id="disclaimerSection"');
  const mainIndex = html.indexOf('id="mainSection"');

  assert.ok(errorIndex > 0 && errorIndex < disclaimerIndex && errorIndex < mainIndex);
});

test("clearing the input never auto-refills the old proxy on empty submit or disconnect", async () => {
  const { $ } = loadPopup({ local: { disclaimerAccepted: true, active: true, proxy } });
  await settle();

  $("clearButton").dispatch("click");
  assert.equal($("proxyInput").value, "");
  assert.equal($("proxyInput").focused, true);
  assert.equal($("clearButton").hidden, true);

  // Disconnecting with a cleared field keeps the field empty.
  flip($("proxyToggle"), false);
  await settle();
  assert.equal($("proxyInput").value, "");

  // Turning on with an empty field reports the error and keeps the field empty.
  flip($("proxyToggle"), true);
  await settle();
  assert.equal($("proxyInput").value, "");
  assert.match($("errorMessage").textContent, /Paste a proxy/);
});

test("editing the proxy while active shows a one-click Switch button", async () => {
  const { chrome, $ } = loadPopup({
    local: { disclaimerAccepted: true, active: true, proxy },
    incognitoAllowed: false,
  });
  await settle();

  assert.equal($("incognitoNotice").hidden, false);
  assert.equal($("shortcutHint").hidden, false);
  assert.equal($("shortcutHint").textContent, "Alt+Shift+P");
  assert.equal($("switchButton").hidden, true);

  $("proxyInput").value = "new.example.com:9090";
  $("proxyInput").dispatch("input");
  assert.equal($("switchButton").hidden, false);

  $("switchButton").dispatch("click");
  await settle();

  assert.equal(chrome.storage.local.data.active, true);
  assert.equal(chrome.storage.local.data.proxy.host, "new.example.com");
  assert.equal($("statusText").textContent, "On · http://new.example.com:9090");
  assert.equal($("switchButton").hidden, true);
});

test("copy uses only the active host and a masked password survives reconnect", async () => {
  const { $, chrome, clipboard } = loadPopup({ local: { active: true, proxy, disclaimerAccepted: true } });
  await settle();
  $("copyButton").dispatch("click");
  await settle();
  assert.equal(clipboard.text, proxy.host);
  flip($("proxyToggle"), false);
  await settle();
  flip($("proxyToggle"), true);
  await settle();
  assert.deepEqual({ ...chrome.storage.local.data.proxy }, proxy);
});

test("token-only login stays masked and pasted line breaks are rejected before Chrome strips them", async () => {
  const { $ } = loadPopup({ local: { proxy: { ...proxy, password: "" }, disclaimerAccepted: true } });
  await settle();
  assert.doesNotMatch($("proxyInput").value, /user/);
  const event = $("proxyInput").dispatch("paste", {
    clipboardData: { getData: () => "a.example:8080\nb.example:1234" },
  });
  assert.equal(event.defaultPrevented, true);
  assert.match($("errorMessage").textContent, /one line/);
});
