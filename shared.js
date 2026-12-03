(function initProxyShared() {
  "use strict";

  // Local addresses always connect directly so local servers and forwarders keep working.
  const BYPASS_LIST = Object.freeze(["localhost", "127.0.0.1", "<local>"]);
  const SCHEMES = new Set(["http", "https"]);
  const SCHEME_PREFIX = /^([a-z][a-z0-9+.-]*):\/\//i;
  const UNSUPPORTED_SCHEME = "Unsupported proxy scheme. This extension supports only HTTP and HTTPS.";
  const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

  function authorityOf(raw) {
    return raw.replace(SCHEME_PREFIX, "").split(/[/?#]/, 1)[0];
  }

  function decodeCredential(value, label) {
    // Allow literal '%' in raw passwords (e.g. "100%ok") while still decoding valid %XX escapes.
    const safe = value.replace(/%(?![0-9a-f]{2})/gi, "%25");
    try {
      return decodeURIComponent(safe);
    } catch (_error) {
      throw new Error(`Invalid ${label} encoding. Check special characters.`);
    }
  }

  function validateUrlParts(url, authorityText) {
    // URL drops explicit default ports (80 for HTTP, 443 for HTTPS), so read the port from the text.
    const explicitPort = (authorityText.match(/:(\d+)$/) || [])[1];
    const port = Number(url.port || explicitPort);

    if (!url.hostname) {
      throw new Error("Proxy URL must include host.");
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("Proxy port must be a number from 1 to 65535.");
    }
    if ((url.pathname && url.pathname !== "/") || url.search || url.hash) {
      throw new Error("Proxy URL must not include path, query, or hash.");
    }

    return port;
  }

  function parseProxyUrl(raw) {
    const schemeMatch = raw.match(SCHEME_PREFIX);
    const scheme = schemeMatch && schemeMatch[1];
    if (!scheme || !SCHEMES.has(scheme.toLowerCase())) {
      throw new Error(UNSUPPORTED_SCHEME);
    }

    const normalizedScheme = scheme.toLowerCase();
    const rest = raw.slice(schemeMatch[0].length);
    const atIndex = rest.lastIndexOf("@");
    const hasPathBeforeAt =
      atIndex !== -1 && /^[^/@]+:\d+\//.test(rest.slice(0, atIndex)) && !rest.slice(atIndex + 1).includes(":");

    if (atIndex !== -1 && !hasPathBeforeAt) {
      const rawCredentials = rest.slice(0, atIndex);
      const hostAndRest = rest.slice(atIndex + 1);
      const separator = rawCredentials.indexOf(":");
      if (separator <= 0) {
        throw new Error("Proxy URL must include username and password.");
      }

      const username = decodeCredential(rawCredentials.slice(0, separator), "username");
      const password = decodeCredential(rawCredentials.slice(separator + 1), "password");
      if (!username) {
        throw new Error("Proxy URL must include username and password.");
      }

      const normalizedUrl = `${normalizedScheme}://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${hostAndRest}`;
      let url;
      try {
        url = new URL(normalizedUrl);
      } catch (_error) {
        throw new Error("Invalid proxy URL. Check username, password, host, and port.");
      }

      const port = validateUrlParts(url, hostAndRest.split(/[/?#]/, 1)[0]);
      return { scheme: normalizedScheme, username, password, host: url.hostname, port };
    }

    let url;
    try {
      url = new URL(raw);
    } catch (_error) {
      throw new Error("Invalid proxy URL. Check username, password, host, and port.");
    }

    const port = validateUrlParts(url, authorityOf(raw));
    return {
      scheme: url.protocol.replace(":", "").toLowerCase(),
      username: "",
      password: "",
      host: url.hostname,
      port,
    };
  }

  // Accepts scheme://user:pass@host:port, user:pass@host:port, host:port and host:port:user:pass.
  function parseProxyInput(input) {
    let raw = String(input || "").trim();
    if (!raw) {
      throw new Error("Paste a proxy address first.");
    }
    if (CONTROL_CHARS.test(raw)) {
      throw new Error("Paste a single proxy on one line without tabs or line breaks.");
    }

    raw = raw.replace(/^(?:https?_proxy|all_proxy)\s*=\s*/i, "").trim();
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      raw = raw.slice(1, -1).trim();
    }
    if (!raw) {
      throw new Error("Paste a proxy address first.");
    }

    if (SCHEME_PREFIX.test(raw)) {
      return parseProxyUrl(raw);
    }

    // Common seller format: host:port:user:pass (the password may contain colons).
    const parts = raw.split(":");
    const isIpv4Host = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(parts[0]);
    const endsWithAtHostPort = /@(?:\[[^\]]+\]|[^@/:]+):\d+\/?$/.test(raw);
    const looksLikeUserAtHost =
      !isIpv4Host && endsWithAtHostPort && (parts[2].includes("@") || !parts[0].includes("."));
    if (parts.length >= 4 && /^\d+$/.test(parts[1]) && !looksLikeUserAtHost) {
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

  function buildProxyConfig(proxy) {
    return {
      mode: "fixed_servers",
      rules: {
        singleProxy: { scheme: proxy.scheme, host: proxy.host, port: proxy.port },
        bypassList: [...BYPASS_LIST],
      },
    };
  }

  globalThis.ProxyShared = { SCHEMES, parseProxyInput, formatProxyString, buildProxyConfig };
})();
