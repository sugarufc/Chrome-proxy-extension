(function initProxyShared() {
  "use strict";

  // Local addresses always connect directly so local servers and forwarders keep working.
  const BYPASS_LIST = Object.freeze(["localhost", "127.0.0.1", "<local>"]);
  const SCHEMES = new Set(["http", "https"]);
  const SCHEME_PREFIX = /^([a-z][a-z0-9+.-]*):\/\//i;
  const message = (key) => chrome.i18n.getMessage(key);
  const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

  const MASK = "••••••";

  function decodeCredential(value) {
    // Allow literal '%' in raw passwords (e.g. "100%ok") while still decoding valid %XX escapes.
    const safe = value.replace(/%(?![0-9a-f]{2})/gi, "%25");
    try {
      return decodeURIComponent(safe);
    } catch (_error) {
      throw new Error(message("encoding"));
    }
  }

  function parseProxyUrl(raw) {
    const prefix = raw.match(SCHEME_PREFIX);
    const scheme = prefix?.[1].toLowerCase();
    if (!SCHEMES.has(scheme)) {
      throw new Error(message("scheme"));
    }

    const rest = raw.slice(prefix[0].length);
    const at = rest.lastIndexOf("@");
    const credentials = rest.slice(0, Math.max(at, 0));
    const endpoint = rest.slice(at + 1).replace(/\/$/, "");
    let username = "";
    let password = "";

    // Never let a second authority or a path turn the first host into a password.
    if (/[@/?#\\]/.test(credentials)) {
      throw new Error(message(endpoint.includes(":") ? "ambiguous" : "path"));
    }
    if (at >= 0) {
      const separator = credentials.indexOf(":");
      if (separator <= 0) throw new Error(message("pair"));
      username = decodeCredential(credentials.slice(0, separator));
      password = decodeCredential(credentials.slice(separator + 1));
      if (username.includes(MASK) || password.includes(MASK)) throw new Error(message("editMasked"));
      if (CONTROL_CHARS.test(username) || CONTROL_CHARS.test(password)) {
        throw new Error(message("encoding"));
      }
    }

    // Validate before URL normalizes dot segments or drops a default port.
    if (/[/?#\\]/.test(endpoint)) throw new Error(message("path"));
    let url;
    try {
      url = new URL(scheme + "://" + endpoint);
    } catch {
      throw new Error(message("invalid"));
    }
    if (!url.hostname) throw new Error(message("host"));
    const port = Number(endpoint.match(/:(\d+)$/)?.[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(message("port"));
    // URL also accepts octal, hex and shorthand IPv4 literals. Don't silently change a pasted IP.
    if (/^\d+(\.\d+){3}$/.test(url.hostname) && endpoint.slice(0, endpoint.lastIndexOf(":")) !== url.hostname)
      throw new Error(message("ambiguous"));
    return { scheme, username, password, host: url.hostname, port };
  }

  // Accepts scheme://user:pass@host:port, user:pass@host:port, host:port and host:port:user:pass.
  function parseProxyInput(input) {
    let raw = String(input || "").trim();
    if (!raw) {
      throw new Error(message("empty"));
    }
    if (raw.includes(MASK)) throw new Error(message("editMasked"));
    if (CONTROL_CHARS.test(raw)) {
      throw new Error(message("oneLine"));
    }

    raw = raw.replace(/^(?:https?_proxy|all_proxy)\s*=\s*/i, "").trim();
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      raw = raw.slice(1, -1).trim();
    }
    if (!raw) {
      throw new Error(message("empty"));
    }

    if (SCHEME_PREFIX.test(raw)) {
      return parseProxyUrl(raw);
    }

    // Common seller format: host:port:user:pass (the password may contain colons).
    const parts = raw.split(":");
    if (parts.length >= 4 && /^\d+$/.test(parts[1]) && !parts[0].startsWith("[")) {
      // Both host:port:user:pass and user:pass@host:port may be valid. Never pick one by guessing.
      if (/@(?:\[[^\]]+\]|[^@/:?#\\]+):\d+\/?$/.test(raw) || /[/?#@\\]/.test(parts[0]))
        throw new Error(message("ambiguous"));
      const [host, port, username, ...password] = parts;
      const credentials = `${encodeURIComponent(username)}:${encodeURIComponent(password.join(":"))}`;
      return parseProxyUrl(`http://${credentials}@${host}:${port}`);
    }

    return parseProxyUrl(`http://${raw}`);
  }

  function formatProxyString(proxy) {
    if (!proxy || !proxy.host) {
      return "";
    }

    const auth = proxy.username
      ? `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password || "")}@`
      : "";
    return `${proxy.scheme}://${auth}${proxy.host}:${proxy.port}`;
  }

  function serverHost(host) {
    return host.toLowerCase().replace(/^\[(.+)\]$/, "$1");
  }

  function buildProxyConfig(proxy) {
    return {
      mode: "fixed_servers",
      rules: {
        singleProxy: { scheme: proxy.scheme, host: serverHost(proxy.host), port: proxy.port },
        bypassList: [...BYPASS_LIST],
      },
    };
  }

  globalThis.ProxyShared = { message, MASK, SCHEMES, serverHost, parseProxyInput, formatProxyString, buildProxyConfig };
})();
