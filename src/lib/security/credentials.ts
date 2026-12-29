// Shared by the cURL importer, form and server. Never infer safety from authType alone.
export function sensitiveField(name: string): boolean {
  const key = name
    .trim()
    .toLowerCase()
    .replace(/[-_.\s]/g, "");
  return (
    /(?:authorization|apikey|subscriptionkey|token|password|passwd|secret|signature|cookie|credential|sessionid|privatekey|accesskey)$/.test(
      key,
    ) || ["auth", "key", "sig", "pwd", "session"].includes(key)
  );
}

type Fields = { key: string; value: string }[];
export interface CredentialSource {
  authValue?: string;
  headers?: Fields;
  queryParams?: Fields;
  url?: string;
  body?: string;
}

export function collectSecrets(
  input: CredentialSource,
  response?: unknown,
): string[] {
  const secrets = new Set<string>();
  const add = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    secrets.add(trimmed);
    const credentials = /^(?:Bearer|Basic|Token)\s+(.+)$/i.exec(trimmed);
    if (credentials) secrets.add(credentials[1]);
  };
  const field = (value: string, name: string) => {
    if (sensitiveField(name)) add(value);
  };
  add(input.authValue ?? "");
  for (const { key, value } of [
    ...(input.headers ?? []),
    ...(input.queryParams ?? []),
  ]) {
    field(value, key);
  }
  if (input.url) {
    try {
      new URL(input.url).searchParams.forEach(field);
    } catch {
      /* validated separately */
    }
  }
  const visit = (data: unknown, sensitive = false, depth = 0): void => {
    if (depth > 64 || secrets.size > 64)
      throw new Error("Response exceeded redaction limits.");
    if (data && typeof data === "object") {
      for (const [key, val] of Object.entries(data))
        visit(val, sensitive || sensitiveField(key), depth + 1);
    } else if (
      sensitive &&
      (typeof data === "string" || typeof data === "number")
    ) {
      add(String(data));
    }
  };
  if (input.body) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.body);
    } catch {
      new URLSearchParams(input.body).forEach(field);
    }
    visit(parsed);
  }
  visit(response);
  return [...secrets];
}
