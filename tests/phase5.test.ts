import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { parseCurlCommand } from "../src/lib/custom/curl-parser";
import { executeCustomRequest } from "../src/lib/custom/executor";
import { handleCustomPost } from "../src/lib/custom/route-handler";
import {
  isDisallowedResolvedIp,
  validateAndPinCustomUrl,
} from "../src/lib/security/custom-ssrf";
import { InMemorySlidingWindowLimiter } from "../src/lib/security/rate-limit";

const PUBLIC_DNS = async () => [
  { address: "93.184.216.34", family: 4 as const },
];
const DUMMY_CUSTOM_SECRET = ["custom", "secret", "tok", "771122"].join("-");

test("SSRF guard rejects localhost, private IPs, metadata, decimal/octal/hex IPs, IPv4-mapped IPv6, credentials, and non-443 ports", async () => {
  const blockedUrls = [
    "https://localhost/v1/models",
    "https://127.0.0.1/v1/models",
    "https://0.0.0.0/v1/models",
    "https://[::1]/v1/models",
    "https://10.0.0.1/v1/models",
    "https://172.16.0.1/v1/models",
    "https://172.31.255.254/v1/models",
    "https://192.168.1.10/v1/models",
    "https://169.254.169.254/latest/meta-data/",
    "https://metadata.google.internal/computeMetadata/v1/",
    "https://service.internal/admin",
    "https://printer.local/api",
    "https://2130706433/v1",
    "https://0177.0.0.1/v1",
    "https://0x7f000001/v1",
    "https://0x7f.0.0.1/v1",
    "https://[::ffff:127.0.0.1]/v1",
    "https://[::ffff:169.254.169.254]/latest",
    "https://user:pass@api.example.com/v1",
    "https://api.example.com:8443/v1",
    "http://api.example.com/v1",
  ];

  for (const target of blockedUrls) {
    await assert.rejects(
      () => validateAndPinCustomUrl(target, { dnsLookup: PUBLIC_DNS }),
      `Expected SSRF rejection for ${target}`,
    );
  }

  assert.equal(isDisallowedResolvedIp("::ffff:10.0.0.1"), true);
  assert.equal(isDisallowedResolvedIp("0:0:0:0:0:0:0:1"), true); // expanded ::1
  assert.equal(isDisallowedResolvedIp("::127.0.0.1"), true); // deprecated IPv4-compatible
  assert.equal(isDisallowedResolvedIp("64:ff9b::127.0.0.1"), true); // NAT64
  assert.equal(isDisallowedResolvedIp("2002:7f00:0001::"), true); // 6to4
  assert.equal(isDisallowedResolvedIp("2001::1"), true); // Teredo
  assert.equal(isDisallowedResolvedIp("fec0::1"), true); // site-local
  assert.equal(isDisallowedResolvedIp("192.0.2.1"), true); // TEST-NET-1
  assert.equal(isDisallowedResolvedIp("198.18.0.1"), true); // benchmarking
  assert.equal(isDisallowedResolvedIp("100.64.0.1"), true); // CGNAT
  assert.equal(isDisallowedResolvedIp("224.0.0.1"), true); // multicast
  assert.equal(isDisallowedResolvedIp("255.255.255.255"), true); // broadcast
  assert.equal(isDisallowedResolvedIp("93.184.216.34"), false);

  await assert.rejects(
    () =>
      validateAndPinCustomUrl("https://localhost./v1", {
        dnsLookup: PUBLIC_DNS,
      }),
    /SSRF/i,
  );

  // Hostname resolving to a private IP is blocked
  await assert.rejects(
    () =>
      validateAndPinCustomUrl("https://rebind.example.com/v1", {
        dnsLookup: async () => [{ address: "10.0.0.5", family: 4 }],
      }),
    /disallowed private or reserved IP/i,
  );

  // Hostname resolving to mixed public + private IPs is blocked (validates EVERY IP)
  await assert.rejects(
    () =>
      validateAndPinCustomUrl("https://dual.example.com/v1", {
        dnsLookup: async () => [
          { address: "93.184.216.34", family: 4 },
          { address: "192.168.1.50", family: 4 },
        ],
      }),
    /disallowed private or reserved IP/i,
  );
});

test("cURL parser handles GET/POST, quoted bodies, multiple -H headers, -u Basic auth, and rejects unsupported flags", () => {
  const parsedPost = parseCurlCommand(
    `curl -X POST https://api.example.com/v1/chat?foo=bar \\
      -H "Authorization: Bearer my-secret-123" \\
      -H 'Content-Type: application/json' \\
      -H "X-Custom: val" \\
      -d '{"prompt":"hello \\"world\\""}'`,
  );
  assert.equal(parsedPost.method, "POST");
  assert.equal(parsedPost.url, "https://api.example.com/v1/chat");
  assert.equal(parsedPost.authType, "bearer");
  assert.equal(parsedPost.authValue, "my-secret-123");
  assert.deepEqual(parsedPost.queryParams, [{ key: "foo", value: "bar" }]);
  assert.equal(parsedPost.headers.length, 2);
  assert.equal(parsedPost.body, '{"prompt":"hello \\"world\\""}');

  const parsedBasic = parseCurlCommand(
    "curl -u alice:s3cr3t https://api.example.com/v1/items",
  );
  assert.equal(parsedBasic.method, "GET");
  assert.equal(parsedBasic.authType, "api_key_header");
  assert.match(parsedBasic.authValue, /^Basic /);

  for (const badCmd of [
    "curl -F file=@/etc/passwd https://api.example.com/upload",
    "curl -k https://api.example.com/v1",
    "curl -L https://api.example.com/v1",
    "curl -x http://127.0.0.1:8080 https://api.example.com/v1",
    "curl -b session=abc https://api.example.com/v1",
    "curl --resolve api.example.com:443:127.0.0.1 https://api.example.com/v1",
  ]) {
    assert.throws(() => parseCurlCommand(badCmd), /Unsupported cURL flag/i);
  }
});

test("DNS rebinding protection pins IP on first lookup, blocks smuggling/cookie headers, handles redirects safely, and enforces limits", async (t) => {
  let serverMode: "echo" | "redirect-public" | "redirect-private" | "oversized" | "timeout" =
    "echo";

  const server = http.createServer((req, res) => {
    if (serverMode === "redirect-public") {
      res.writeHead(302, { Location: "https://api.example.com/v2/models" });
      res.end();
      return;
    }
    if (serverMode === "redirect-private") {
      res.writeHead(302, { Location: "https://169.254.169.254/latest/meta-data/" });
      res.end();
      return;
    }
    if (serverMode === "oversized") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("x".repeat(1200 * 1024)); // 1.2 MB (> 1 MB cap)
      return;
    }
    if (serverMode === "timeout") {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200);
          res.end("late");
        }
      }, 300);
      return;
    }

    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": "session=super-secret-cookie",
        "X-Echo-Token": `Bearer ${DUMMY_CUSTOM_SECRET}`,
      });
      res.end(
        JSON.stringify({
          ok: true,
          echoAuth: req.headers.authorization,
          subLeak: DUMMY_CUSTOM_SECRET.slice(0, 8),
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  t.after(() => server.close());

  const { port } = server.address() as AddressInfo;
  const localUrl = `http://127.0.0.1:${port}/v1/test`;
  const localhostUrl = `http://localhost:${port}/v1/test`;

  // 1. DNS rebinding: dnsLookup called ONCE per request; second lookup would return private IP if called
  let lookupCount = 0;
  const rebindingDns = async () => {
    lookupCount += 1;
    return lookupCount === 1
      ? [{ address: "127.0.0.1", family: 4 as const }]
      : [{ address: "10.0.0.99", family: 4 as const }];
  };

  serverMode = "echo";
  const okRes = await executeCustomRequest({
    input: {
      name: "Echo Check",
      method: "POST",
      url: localhostUrl,
      authType: "bearer",
      authValue: DUMMY_CUSTOM_SECRET,
      body: '{"ping":1}',
    },
    dnsLookup: rebindingDns,
    allowTestLocalhostHttp: true,
  });
  assert.equal(okRes.status, "PASS");
  assert.equal(lookupCount, 1);
  assert.equal(okRes.responseHeaders["set-cookie"], "[REDACTED]");
  const serialized = JSON.stringify(okRes);
  assert.equal(serialized.includes(DUMMY_CUSTOM_SECRET), false);
  assert.equal(serialized.includes("771122"), false);

  // 2. Redirect to private IP is blocked
  serverMode = "redirect-private";
  const blockedRedir = await executeCustomRequest({
    input: {
      method: "GET",
      url: localUrl,
      authType: "none",
    },
    allowTestLocalhostHttp: true,
  });
  assert.equal(blockedRedir.redirectBlocked, true);
  assert.equal(blockedRedir.redirectLocation, null);
  assert.match(blockedRedir.reason, /blocked by SSRF policy/i);

  // 3. Redirect to public HTTPS host is shown, not auto-followed
  serverMode = "redirect-public";
  const publicRedir = await executeCustomRequest({
    input: {
      method: "GET",
      url: localUrl,
      authType: "none",
    },
    dnsLookup: PUBLIC_DNS,
    allowTestLocalhostHttp: true,
  });
  assert.equal(publicRedir.redirectBlocked, false);
  assert.equal(
    publicRedir.redirectLocation,
    "https://api.example.com/v2/models",
  );

  // 4. Response > 1 MB is truncated safely
  serverMode = "oversized";
  const capped = await executeCustomRequest({
    input: {
      method: "GET",
      url: localUrl,
      authType: "none",
    },
    allowTestLocalhostHttp: true,
  });
  assert.equal(capped.truncated, true);

  // 5. Timeout maps to TIMEOUT
  serverMode = "timeout";
  const timedOut = await executeCustomRequest({
    input: {
      method: "GET",
      url: localUrl,
      authType: "none",
    },
    allowTestLocalhostHttp: true,
    timeoutMs: 80,
  });
  assert.equal(timedOut.status, "TIMEOUT");

  // 6. Cookie / Host / Transfer-Encoding / multipart headers blocked with 400
  const smugglingRes = await handleCustomPost(
    new Request("http://localhost:3000/api/custom", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        method: "POST",
        url: "https://api.example.com/v1/echo",
        costConfirmed: true,
        authType: "none",
        headers: [{ key: "Cookie", value: "a=b" }],
      }),
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 10,
        remaining: 9,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
      dnsLookup: PUBLIC_DNS,
    },
  );
  assert.equal(smugglingRes.status, 400);

  // 7. Custom rate limit (10 per 10 min) returns 429 on 11th request
  const customLimiter = new InMemorySlidingWindowLimiter(10, 10 * 60 * 1000);
  for (let i = 0; i < 10; i++) {
    assert.equal(customLimiter.check("203.0.113.5").allowed, true);
  }
  const blockedRate = customLimiter.check("203.0.113.5");
  assert.equal(blockedRate.allowed, false);

  const res429 = await handleCustomPost(
    new Request("http://localhost:3000/api/custom", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        method: "GET",
        url: "https://api.example.com/v1",
        authType: "none",
      }),
    }),
    { checkRateLimit: async () => blockedRate },
  );
  assert.equal(res429.status, 429);
  assert.ok(Number(res429.headers.get("Retry-After")) > 0);
});
