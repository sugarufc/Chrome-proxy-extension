// The only allowed destination is a loopback fixture. Nothing is forwarded to the Internet.
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const { Buffer } = require("node:buffer");
const { execFileSync } = require("node:child_process");
const { createHash, randomUUID, X509Certificate } = require("node:crypto");

function certificate() {
  const pem = execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=local-audit.invalid",
      "-addext",
      "subjectAltName=DNS:local-audit.invalid,IP:127.0.0.1",
      "-keyout",
      "/dev/stdout",
      "-out",
      "/dev/stdout",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
  const cert = pem.match(/-----BEGIN CERTIFICATE-----[^]+?-----END CERTIFICATE-----/)[0];
  const key = pem.match(/-----BEGIN (?:RSA )?PRIVATE KEY-----[^]+?-----END (?:RSA )?PRIVATE KEY-----/)[0];
  const spki = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
  return { tls: { key, cert }, pin: createHash("sha256").update(spki).digest("base64") };
}

async function startLab(t) {
  const { tls, pin } = certificate();
  const login = "trial:" + randomUUID();
  const basic = "Basic " + Buffer.from(login).toString("base64");
  const host = "local-audit.invalid";
  const tunnelPorts = new Set();
  const counters = { direct: 0, proxied: 0, refused: 0 };
  function reply(req, res, route) {
    // Chrome may finish a previous page's icon fetch after the next test starts.
    if (req.url.endsWith("/favicon.ico")) {
      res.writeHead(204);
      return res.end();
    }
    counters[route]++;
    res.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "text/plain", Connection: "close" });
    res.end(route);
  }

  async function listen(server, address = "127.0.0.1") {
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, address, resolve));
    t.after(() => server.close());
    return server.address().port;
  }

  const httpPort = await listen(http.createServer((req, res) => reply(req, res, "direct")));
  const tlsPort = await listen(
    https.createServer(tls, (req, res) => {
      reply(req, res, tunnelPorts.has(req.socket.remotePort) ? "proxied" : "direct");
    }),
  );

  async function proxy({ auth = false, secure = false, ipv6 = false } = {}) {
    const reject = (req) => auth && req.headers["proxy-authorization"] !== basic;
    function handle(req, res) {
      if (req.headers.host !== host + ":" + httpPort) {
        res.writeHead(403);
        return res.end();
      }
      if (reject(req)) {
        counters.refused++;
        res.writeHead(407, { "Proxy-Authenticate": 'Basic realm="audit"', "Content-Length": 0 });
        return res.end();
      }
      reply(req, res, "proxied");
    }
    const server = secure ? https.createServer(tls, handle) : http.createServer(handle);
    server.on("connect", (req, socket, head) => {
      socket.on("error", () => socket.destroy());
      if (req.url !== host + ":" + tlsPort) return socket.destroy();
      if (reject(req)) {
        counters.refused++;
        return socket.end(
          'HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="audit"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n',
        );
      }
      const upstream = net.connect(tlsPort, "127.0.0.1", () => {
        // Only a connection opened by this proxy can count as a tunneled HTTPS request.
        const port = upstream.localPort;
        tunnelPorts.add(port);
        upstream.on("close", () => tunnelPorts.delete(port));
        socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        socket.pipe(upstream).pipe(socket);
      });
      upstream.on("error", () => socket.destroy());
      socket.on("close", () => upstream.destroy());
    });
    const port = await listen(server, ipv6 ? "::1" : "127.0.0.1");
    const endpoint = (ipv6 ? "[::1]" : "127.0.0.1") + ":" + port;
    const scheme = secure ? "https://" : "http://";
    return {
      address: scheme + endpoint,
      input: scheme + (auth ? login + "@" : "") + endpoint,
      wrong: scheme + "trial:wrong@" + endpoint,
    };
  }
  async function unavailable() {
    const server = net.createServer();
    const port = await listen(server);
    await new Promise((resolve) => server.close(resolve));
    return "127.0.0.1:" + port;
  }
  return {
    pin,
    proxy,
    unavailable,
    counters,
    http: "http://" + host + ":" + httpPort,
    https: "https://" + host + ":" + tlsPort,
  };
}
module.exports = { startLab };
