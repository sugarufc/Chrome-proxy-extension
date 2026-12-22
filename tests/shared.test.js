const assert = require("node:assert/strict");
const test = require("node:test");

const { createChromeMock, loadScripts } = require("./helpers/load-extension-scripts.js");

function shared() {
  return loadScripts(["shared.js"], createChromeMock()).ProxyShared;
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("parseProxyUrl accepts HTTP and HTTPS proxy URLs with and without credentials", () => {
  const { parseProxyInput: parseProxyUrl } = shared();

  assert.deepEqual(plain(parseProxyUrl(" http://user:pass@example.com:8080 ")), {
    scheme: "http",
    username: "user",
    password: "pass",
    host: "example.com",
    port: 8080,
  });

  assert.deepEqual(plain(parseProxyUrl("https://proxy.example.com:8443")), {
    scheme: "https",
    username: "",
    password: "",
    host: "proxy.example.com",
    port: 8443,
  });

  assert.throws(() => parseProxyUrl("socks5://127.0.0.1:1080"), /only HTTP and HTTPS/);
});

test("parseProxyUrl preserves explicitly specified default ports", () => {
  const { parseProxyInput: parseProxyUrl } = shared();

  assert.equal(parseProxyUrl("https://user:pass@example.com:443").port, 443);
  assert.equal(parseProxyUrl("http://user:pass@example.com:80").port, 80);
});

test("parseProxyUrl accepts encoded credentials and unambiguous raw password characters", () => {
  const { parseProxyInput: parseProxyUrl } = shared();

  assert.equal(parseProxyUrl("http://user:pa%40ss%3Aword%2Fok%23x%3Fy@example.com:8080").password, "pa@ss:word/ok#x?y");
  assert.throws(() => parseProxyUrl("http://user:pa@ss@example.com:8080"), /Ambiguous/);
  assert.equal(parseProxyUrl("http://user:pa%40ss@example.com:8080").password, "pa@ss");
  assert.equal(parseProxyUrl("http://user:pa:ss@example.com:8080").password, "pa:ss");
  assert.equal(parseProxyUrl("http://user:100%ok@example.com:8080").password, "100%ok");
  assert.deepEqual(plain(parseProxyUrl("http://api-token:@example.com:8080")), {
    scheme: "http",
    username: "api-token",
    password: "",
    host: "example.com",
    port: 8080,
  });
});

test("parseProxyUrl validates required fields and port boundaries", () => {
  const { parseProxyInput: parseProxyUrl } = shared();

  assert.equal(parseProxyUrl("http://u:p@example.com:1").port, 1);
  assert.equal(parseProxyUrl("http://u:p@example.com:65535").port, 65535);
  assert.throws(() => parseProxyUrl("http://u:p@example.com:0"), /port/);
  assert.throws(() => parseProxyUrl("http://u:p@example.com:66000"), /port/);
  assert.throws(() => parseProxyUrl("ftp://u:p@example.com:21"), /Unsupported proxy scheme/);
  assert.throws(() => parseProxyUrl("http://u:p@:8080"), /Invalid proxy URL|host/);
  assert.throws(() => parseProxyUrl("http://u:p@example.com:8080/path"), /must not include path/);
});

test("parseProxyInput accepts URLs, host:port, user:pass@host:port, and host:port:user:pass", () => {
  const { parseProxyInput } = shared();

  assert.throws(() => parseProxyInput("socks5://127.0.0.1:1080"), /only HTTP and HTTPS/);
  assert.throws(() => parseProxyInput(""), /Paste a proxy/);
  assert.throws(() => parseProxyInput("ftp://example.com:21"), /Unsupported proxy scheme/);
  assert.throws(() => parseProxyInput("proxy.example.com"), /port/);
  assert.throws(() => parseProxyInput("http://user@proxy.example.com:8080"), /username and password/);

  assert.deepEqual(plain(parseProxyInput(" proxy.example.com:8080 ")), {
    scheme: "http",
    username: "",
    password: "",
    host: "proxy.example.com",
    port: 8080,
  });
  assert.deepEqual(plain(parseProxyInput("user:pass@proxy.example.com:8080")), {
    scheme: "http",
    username: "user",
    password: "pass",
    host: "proxy.example.com",
    port: 8080,
  });
  assert.deepEqual(plain(parseProxyInput("203.0.113.10:8080:proxy-user:pa:ss")), {
    scheme: "http",
    username: "proxy-user",
    password: "pa:ss",
    host: "203.0.113.10",
    port: 8080,
  });
});

test("host:port:user:pass keeps any character in the password, including @ and /", () => {
  const { parseProxyInput } = shared();

  const parsed = parseProxyInput("203.0.113.10:8080:proxy-user:p@ss/w:rd#1");

  assert.equal(parsed.password, "p@ss/w:rd#1");
  assert.equal(parsed.host, "203.0.113.10");
  assert.equal(parsed.port, 8080);
  assert.equal(parseProxyInput("1.2.3.4:8080:me@company.com:secret").username, "me@company.com");
  assert.equal(parseProxyInput("1.2.3.4:8080:user:100%ok").password, "100%ok");

  assert.deepEqual(plain(parseProxyInput("user:p:w@proxy.example.com:8080")), {
    scheme: "http",
    username: "user",
    password: "p:w",
    host: "proxy.example.com",
    port: 8080,
  });
  assert.deepEqual(plain(parseProxyInput("http://user:1234:pass@proxy.example.com:8080")), {
    scheme: "http",
    username: "user",
    password: "1234:pass",
    host: "proxy.example.com",
    port: 8080,
  });
  assert.deepEqual(plain(parseProxyInput("http://user:1234:a:b@proxy.example.com:8080")), {
    scheme: "http",
    username: "user",
    password: "1234:a:b",
    host: "proxy.example.com",
    port: 8080,
  });
  assert.deepEqual(plain(parseProxyInput("http://user:1234:pass@[2001:db8::1]:8080")), {
    scheme: "http",
    username: "user",
    password: "1234:pass",
    host: "[2001:db8::1]",
    port: 8080,
  });
  assert.equal(parseProxyInput('  http_proxy="http://user:pass@example.com:8080"  ').host, "example.com");
  assert.equal(parseProxyInput("'https://user:pass@example.com:443'").scheme, "https");

  assert.throws(() => parseProxyInput("http://example.com:8080/@foo"), /must not include path/);
  assert.throws(() => parseProxyInput("foo-bar://host:8080"), /Unsupported proxy scheme/);
  assert.throws(() => parseProxyInput("http://u:p@example.com:8080\nhttp://u:p@b.com:8080"), /one line/);
  assert.throws(() => parseProxyInput("http://u:p\t@example.com:8080"), /one line/);
  assert.throws(() => parseProxyInput('""'), /Paste a proxy/);
});

test("IPv6 proxies work in brackets; host:port:user:pass cannot carry them", () => {
  const { parseProxyInput, formatProxyString } = shared();

  assert.deepEqual(plain(parseProxyInput("http://u:p@[2001:db8::1]:3128")), {
    scheme: "http",
    username: "u",
    password: "p",
    host: "[2001:db8::1]",
    port: 3128,
  });
  assert.equal(parseProxyInput("[::1]:8080").host, "[::1]");
  assert.equal(shared().buildProxyConfig(parseProxyInput("[::1]:8080")).rules.singleProxy.host, "::1");
  assert.equal(formatProxyString(parseProxyInput("u:p@[2001:db8::1]:8080")), "http://u:p@[2001:db8::1]:8080");
  // Without a scheme the colons of an IPv6 address and the separators cannot be told apart.
  assert.throws(() => parseProxyInput("[2001:db8::1]:8080:u:p"), /Invalid proxy URL/);
});

test("formatProxyString writes a string that parseProxyInput reads back", () => {
  const { formatProxyString, parseProxyInput } = shared();
  const proxy = {
    scheme: "https",
    host: "proxy.example.com",
    port: 8443,
    username: "user",
    password: "pa@ss:word/ok#x?y",
  };

  const text = formatProxyString(proxy);

  assert.equal(text, "https://user:pa%40ss%3Aword%2Fok%23x%3Fy@proxy.example.com:8443");
  assert.deepEqual(plain(parseProxyInput(text)), proxy);
  assert.equal(
    formatProxyString({ scheme: "http", host: "proxy.example.com", port: 80, username: "" }),
    "http://proxy.example.com:80",
  );
  assert.equal(formatProxyString(null), "");
});

test("buildProxyConfig routes everything through one proxy except local addresses", () => {
  const { buildProxyConfig } = shared();

  assert.deepEqual(plain(buildProxyConfig({ scheme: "http", host: "proxy.example.com", port: 8080 })), {
    mode: "fixed_servers",
    rules: {
      singleProxy: { scheme: "http", host: "proxy.example.com", port: 8080 },
      bypassList: ["localhost", "127.0.0.1", "<local>"],
    },
  });
});

test("ambiguous addresses and missing password separators give input errors", () => {
  const { parseProxyInput } = shared();
  assert.throws(() => parseProxyInput("user@proxy.example:8080"), /username and password/);
  assert.throws(() => parseProxyInput("http://user:pass@proxy.example:8080/path@other.example:3128"), /Ambiguous/);
});

test("ambiguous credentials never silently redirect to a different proxy", () => {
  const { parseProxyInput } = shared();
  for (const input of [
    "proxy.example:8080:user@example.org:12345",
    "proxy:8080:user@example.org:12345",
    "user.example:1234:abc:def@proxy.example:8080",
    "1.2.3.4:8080:user:p@ss:123",
    "1.2.3.4:8080:me@company.com:12345",
    "http://demo:sample@first.example/path@second.example:3128",
    "http://demo:sample@first.example?@second.example:3128",
    "http://demo:sample/other@second.example:3128",
    "http:/user:test@proxy.example:8080",
    "http://user:%E2%80%A2%E2%80%A2%E2%80%A2%E2%80%A2%E2%80%A2%E2%80%A2@proxy.example:8080",
    "010.010.010.010:8080",
    "localhost:8080:user@example.org:12345",
    "http://user:••••••@proxy.example:8080",
    "http://proxy:8080?next=@other.example:3128",
    "http://user:pa@ss:1/ok?x#y@example.com:8080",
    "http://test:demo@proxy:8080/abc/path@other.example:3128",
    "http://test:demo@proxy:8080\\@other.example:3128",
    "http://proxy.example:8080/../",
    "http://test:demo@proxy.example:8080?next=@other.example:3128",
    "http://test:demo@proxy.example:8080#@other.example:3128",
    "http://test:%0A@proxy.example:8080",
    "http://test%00:demo@proxy.example:8080",
    "http://proxy.example:8080/path@other.example:3128",
  ]) {
    assert.throws(() => parseProxyInput(input));
  }
  assert.equal(parseProxyInput("http://user%40example.org:12345@proxy.example:8080").host, "proxy.example");
});
