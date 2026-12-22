const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const rootDir = path.resolve(__dirname, "..");
const REQUIRED_LOCALES = ["en", "es", "pt_BR", "ru", "de", "fr", "zh_CN", "ja", "ko", "tr", "vi", "id"];

function readJson(fileName) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, fileName), "utf8"));
}

test("manifest CSP allows only the extension's own code and no network access", () => {
  const csp = readJson("manifest.json").content_security_policy.extension_pages;

  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /connect-src|unsafe|https?:/);
});

test("manifest version stays in sync with package.json", () => {
  const manifest = readJson("manifest.json");
  const packageJson = readJson("package.json");

  assert.equal(manifest.version, packageJson.version);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
});

test("manifest requires Chrome 108 or newer", () => {
  const manifest = readJson("manifest.json");

  assert.equal(manifest.minimum_chrome_version, "108");
});

test("manifest uses localization messages and advertises only HTTP and HTTPS proxies", () => {
  const manifest = readJson("manifest.json");

  assert.equal(manifest.default_locale, "en");
  assert.equal(manifest.name, "__MSG_extName__");
  assert.equal(manifest.description, "__MSG_extDescription__");
  assert.equal(manifest.commands["toggle-proxy"].description, "__MSG_toggleCommand__");

  for (const locale of REQUIRED_LOCALES) {
    const messages = readJson(path.join("_locales", locale, "messages.json"));
    assert.match(messages.extName.message, /^Proxy Switcher - .*HTTP.*HTTPS/, locale);
    assert.ok(messages.extName.message.length <= 75, locale);
    assert.ok(messages.extDescription.message.length <= 132, locale);
    assert.match(messages.extDescription.message, /HTTP.*HTTPS/i, locale);
    assert.doesNotMatch(messages.extDescription.message, /SOCKS|\bVPN\b|unblock|anonym/i, locale);
    assert.ok(messages.toggleCommand.message.length > 0, locale);
  }
});

test("manifest declares 16, 32, 48, and 128 icons that exist on disk", () => {
  const manifest = readJson("manifest.json");

  for (const size of ["16", "32", "48", "128"]) {
    assert.ok(fs.existsSync(path.join(rootDir, manifest.icons[size])), `icons[${size}]`);
    assert.ok(fs.existsSync(path.join(rootDir, manifest.action.default_icon[size])), `default_icon[${size}]`);
    assert.ok(fs.existsSync(path.join(rootDir, "icons", `icon${size}-on.png`)), `icon${size}-on`);
  }
});

test("manifest requests only the permissions the extension uses", () => {
  const manifest = readJson("manifest.json");

  assert.deepEqual(manifest.permissions.sort(), ["proxy", "storage", "webRequest", "webRequestAuthProvider"]);
  assert.equal(manifest.optional_permissions, undefined);
  assert.deepEqual(manifest.host_permissions, ["<all_urls>"]);
});

test("manifest declares the proxy toggle keyboard command", () => {
  const manifest = readJson("manifest.json");

  assert.ok(manifest.commands && manifest.commands["toggle-proxy"]);
  assert.ok(manifest.commands["toggle-proxy"].suggested_key.default);
});

test("each locale contains the complete popup and error catalog", () => {
  const keys = Object.keys(readJson("_locales/en/messages.json")).sort();
  assert.ok(keys.includes("restored"));
  for (const locale of REQUIRED_LOCALES) {
    const catalog = readJson(path.join("_locales", locale, "messages.json"));
    assert.deepEqual(Object.keys(catalog).sort(), keys, locale);
    for (const key of keys) assert.ok(catalog[key].message.trim(), locale + " " + key);
  }
});
