import { sensitiveField } from "../security/credentials";

export type CustomHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type CustomAuthType = "none" | "bearer" | "api_key_header" | "query_param";

export interface ParsedCurlCommand {
  method: CustomHttpMethod;
  url: string;
  authType: CustomAuthType;
  authHeaderName: string;
  authValue: string;
  headers: Array<{ key: string; value: string }>;
  queryParams: Array<{ key: string; value: string }>;
  body: string;
}

const UNSUPPORTED_FLAGS = new Set([
  "-f",
  "--form",
  "--form-string",
  "-k",
  "--insecure",
  "-l",
  "--location",
  "--location-trusted",
  "-x",
  "--proxy",
  "-o",
  "--output",
  "-t",
  "--upload-file",
  "-k",
  "--config",
  "--resolve",
  "--connect-to",
  "--unix-socket",
  "-b",
  "--cookie",
  "-c",
  "--cookie-jar",
  "--netrc",
]);

function tokenizeShellWords(input: string): string[] {
  const normalized = input.replace(/\\\r?\n/g, " ").trim();
  const tokens: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let hasToken = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;

    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    if (inDouble) {
      if (ch === "\\" && i + 1 < normalized.length) {
        const next = normalized[i + 1]!;
        if (next === '"' || next === "\\" || next === "$" || next === "`") {
          current += next;
          i++;
          hasToken = true;
          continue;
        }
      }
      if (ch === '"') {
        inDouble = false;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      hasToken = true;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      hasToken = true;
      continue;
    }

    if (ch === "\\" && i + 1 < normalized.length) {
      current += normalized[i + 1]!;
      i++;
      hasToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (inSingle || inDouble) {
    throw new Error("Unterminated quote in cURL command.");
  }

  if (hasToken) {
    tokens.push(current);
  }

  return tokens;
}

export function parseCurlCommand(rawInput: string): ParsedCurlCommand {
  const tokens = tokenizeShellWords(rawInput);
  if (tokens.length === 0) {
    throw new Error("cURL command is empty.");
  }

  if (tokens[0]!.toLowerCase() !== "curl") {
    throw new Error('Command must start with "curl".');
  }

  let explicitMethod: CustomHttpMethod | null = null;
  let url = "";
  let authType: CustomAuthType = "none";
  let authHeaderName = "Authorization";
  let authValue = "";
  const headers: Array<{ key: string; value: string }> = [];
  const dataParts: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i]!;

    if (token === "--url" && i + 1 < tokens.length) {
      url = tokens[++i]!;
      continue;
    }

    if (token === "-X" || token === "--request") {
      if (i + 1 >= tokens.length) {
        throw new Error(`Missing HTTP method after ${token}.`);
      }
      const methodUpper = tokens[++i]!.toUpperCase();
      if (
        methodUpper !== "GET" &&
        methodUpper !== "POST" &&
        methodUpper !== "PUT" &&
        methodUpper !== "PATCH" &&
        methodUpper !== "DELETE"
      ) {
        throw new Error(`Unsupported HTTP method "${methodUpper}".`);
      }
      explicitMethod = methodUpper;
      continue;
    }

    if (token === "-G" || token === "--get") {
      explicitMethod = "GET";
      continue;
    }

    if (token === "-H" || token === "--header") {
      if (i + 1 >= tokens.length) {
        throw new Error(`Missing header value after ${token}.`);
      }
      const rawHeader = tokens[++i]!;
      const colonIdx = rawHeader.indexOf(":");
      if (colonIdx <= 0) {
        throw new Error(`Invalid header format "${rawHeader}". Expected "Key: Value".`);
      }
      const key = rawHeader.slice(0, colonIdx).trim();
      const value = rawHeader.slice(colonIdx + 1).trim();

      if (sensitiveField(key) && authType === "none") {
        if (key.toLowerCase() === "authorization" && /^bearer\s+/i.test(value)) {
          authType = "bearer";
          authHeaderName = "Authorization";
          authValue = value.replace(/^bearer\s+/i, "").trim();
        } else {
          authType = "api_key_header";
          authHeaderName = key;
          authValue = value;
        }
      } else {
        headers.push({ key, value });
      }
      continue;
    }

    if (
      token === "-d" ||
      token === "--data" ||
      token === "--data-raw" ||
      token === "--data-binary"
    ) {
      if (i + 1 >= tokens.length) {
        throw new Error(`Missing body after ${token}.`);
      }
      dataParts.push(tokens[++i]!);
      continue;
    }

    if (token === "-u" || token === "--user") {
      if (i + 1 >= tokens.length) {
        throw new Error(`Missing credentials after ${token}.`);
      }
      const creds = tokens[++i]!;
      const encoded =
        typeof Buffer !== "undefined"
          ? Buffer.from(creds, "utf8").toString("base64")
          : btoa(creds);
      authType = "api_key_header";
      authHeaderName = "Authorization";
      authValue = `Basic ${encoded}`;
      continue;
    }

    // Ignore harmless silent/verbose flags
    if (token === "-s" || token === "--silent" || token === "-v" || token === "--verbose") {
      continue;
    }

    if (token.startsWith("-")) {
      const lowerFlag = token.split("=")[0]!.toLowerCase();
      if (UNSUPPORTED_FLAGS.has(lowerFlag) || token === "-L" || token === "-F") {
        throw new Error(
          `Unsupported cURL flag "${token}". File uploads, redirects, cookies, and proxy/insecure flags are blocked.`,
        );
      }
      throw new Error(`Unsupported cURL flag "${token}".`);
    }

    if (!url) {
      url = token;
    } else {
      throw new Error(`Unexpected extra argument "${token}".`);
    }
  }

  if (!url) {
    throw new Error("No target URL found in cURL command.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("Invalid URL inside cURL command.");
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("Use the auth fields instead of embedding credentials in URLs.");
  }
  const queryParams: Array<{ key: string; value: string }> = [];
  parsedUrl.searchParams.forEach((value, key) => {
    if (sensitiveField(key) && authType === "none" && parsedUrl.searchParams.getAll(key).length === 1) {
      authType = "query_param";
      authHeaderName = key;
      authValue = value;
    } else {
      queryParams.push({ key, value });
    }
  });

  // Strip query params from base URL field so they live cleanly in queryParams
  parsedUrl.search = "";
  const cleanUrl = parsedUrl.toString();

  const body = dataParts.join("&");
  const method: CustomHttpMethod =
    explicitMethod ?? (body.length > 0 ? "POST" : "GET");

  return {
    method,
    url: cleanUrl,
    authType,
    authHeaderName,
    authValue,
    headers,
    queryParams,
    body,
  };
}
