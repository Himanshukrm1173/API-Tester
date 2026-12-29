"use client";

import { collectSecrets, sensitiveField } from "@/lib/security/credentials";
import { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  Plus,
  ShieldAlert,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  isTurnstileSubmitBlocked,
  TURNSTILE_VERIFY_PROMPT,
  TurnstileWidget,
} from "@/components/turnstile-widget";
import {
  buildCustomReport,
  copyTextToClipboard,
  serializeReport,
} from "@/lib/report";
import {
  type CustomAuthType,
  type CustomHttpMethod,
  parseCurlCommand,
} from "@/lib/custom/curl-parser";
import type { TestStatus } from "@/lib/test-engine/status";

interface KeyValueRow {
  key: string;
  value: string;
}

interface CustomApiResult {
  name: string;
  method: string;
  targetOrigin: string;
  status: TestStatus;
  httpStatus: number | null;
  latencyMs: number;
  reason: string;
  preview: string;
  responseHeaders: Record<string, string>;
  rawBodyRedacted: unknown;
  truncated: boolean;
  redirectLocation: string | null;
  redirectBlocked: boolean;
}

function StatusBadge({ status }: { status: TestStatus }) {
  switch (status) {
    case "PASS":
      return (
        <Badge
          variant="outline"
          className="border-emerald-600/40 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/40 dark:text-emerald-300"
        >
          <CheckCircle2 aria-hidden="true" />
          <span>PASS</span>
        </Badge>
      );
    case "NO_ACCESS":
      return (
        <Badge
          variant="outline"
          className="border-rose-600/45 bg-rose-500/15 text-rose-900 dark:border-rose-400/45 dark:text-rose-300"
        >
          <ShieldAlert aria-hidden="true" />
          <span>NO_ACCESS</span>
        </Badge>
      );
    case "RATE_LIMITED":
      return (
        <Badge
          variant="outline"
          className="border-amber-600/45 bg-amber-500/15 text-amber-900 dark:border-amber-400/45 dark:text-amber-300"
        >
          <AlertTriangle aria-hidden="true" />
          <span>RATE_LIMITED</span>
        </Badge>
      );
    case "NOT_SUPPORTED":
      return (
        <Badge variant="secondary">
          <Ban aria-hidden="true" />
          <span>NOT_SUPPORTED</span>
        </Badge>
      );
    case "TIMEOUT":
      return (
        <Badge
          variant="outline"
          className="border-orange-600/45 bg-orange-500/15 text-orange-900 dark:border-orange-400/45 dark:text-orange-300"
        >
          <Clock aria-hidden="true" />
          <span>TIMEOUT</span>
        </Badge>
      );
    default:
      return (
        <Badge
          variant="outline"
          className="border-destructive/40 bg-destructive/15 text-destructive"
        >
          <XCircle aria-hidden="true" />
          <span>{status}</span>
        </Badge>
      );
  }
}

export function CustomApiTester({
  turnstileSiteKey = null,
  initialName,
}: {
  turnstileSiteKey?: string | null;
  initialName?: string;
}) {
  const [curlInput, setCurlInput] = useState("");
  const [curlError, setCurlError] = useState<string | null>(null);
  const [curlSuccess, setCurlSuccess] = useState<string | null>(null);

  const [name, setName] = useState(
    initialName && initialName.trim().length > 0
      ? initialName.trim().slice(0, 80)
      : "Custom API Check",
  );
  const [method, setMethod] = useState<CustomHttpMethod>("GET");
  const [url, setUrl] = useState("https://");
  const [authType, setAuthType] = useState<CustomAuthType>("bearer");
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [authValue, setAuthValue] = useState("");
  const [showAuthValue, setShowAuthValue] = useState(false);

  const [headers, setHeaders] = useState<KeyValueRow[]>([]);
  const [queryParams, setQueryParams] = useState<KeyValueRow[]>([]);
  const [body, setBody] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const busy = useRef(false);
  const missingVerification = !turnstileSiteKey?.trim() && process.env.NODE_ENV === "production";
  const urlWarning = authType === "query_param" || url.includes("?") || queryParams.length > 0;
  const [isRunning, setIsRunning] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [result, setResult] = useState<CustomApiResult | null>(null);
  const [copyReportStatus, setCopyReportStatus] = useState<
    "idle" | "copied" | "error"
  >("idle");

  const handleImportCurl = () => {
    setCurlError(null);
    setCurlSuccess(null);
    try {
      const parsed = parseCurlCommand(curlInput);
      setCurlInput("");
      setShowAuthValue(false);
      setResult(null);
      setRequestError(null);
      setMethod(parsed.method);
      setUrl(parsed.url);
      setAuthType(parsed.authType);
      setAuthHeaderName(parsed.authHeaderName);
      setAuthValue(parsed.authValue);
      setHeaders(parsed.headers);
      setQueryParams(parsed.queryParams);
      setBody(parsed.body);
      setCurlSuccess(
        `Imported ${parsed.method} request from cURL (${parsed.headers.length} extra header${parsed.headers.length === 1 ? "" : "s"}, ${parsed.queryParams.length} query param${parsed.queryParams.length === 1 ? "" : "s"}).`,
      );
    } catch {
      setCurlError("Could not import cURL. Check the URL, headers and supported flags.");
    }
  };

  const handleRunRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current || missingVerification ||
        isTurnstileSubmitBlocked(turnstileSiteKey, captchaToken)) return;
    let target: URL;
    try {
      target = new URL(url.trim());
      if (target.protocol !== "https:" || target.username || target.password || target.port) throw new Error();
    } catch {
      setRequestError("Use an HTTPS URL on port 443 without embedded credentials.");
      return;
    }
    if (!window.confirm(`Send ${method} to ${target.origin}? This may incur charges or change data.` +
        (urlWarning ? " Query values can be recorded in destination logs." : ""))) return;
    busy.current = true;
    setResult(null);

    setIsRunning(true);
    setRequestError(null);

    try {
      const filteredHeaders = headers.filter((h) => h.key.trim().length > 0);
      const filteredQueryParams = queryParams.filter(
        (q) => q.key.trim().length > 0,
      );

      const res = await fetch("/api/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          costConfirmed: true,
          name: name.trim() || "Custom API Request",
          method,
          url: url.trim(),
          authType,
          authHeaderName: authHeaderName.trim() || undefined,
          authValue: authType === "none" ? undefined : authValue.trim() || undefined,
          headers: filteredHeaders,
          queryParams: filteredQueryParams,
          body: method === "GET" ? undefined : body || undefined,
          captchaToken: captchaToken || undefined,
        }),
      });

      const payload = (await res.json().catch(() => null)) as
        | CustomApiResult
        | { error?: string }
        | null;

      if (!res.ok) {
        setRequestError(
          payload && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : `Request failed with HTTP ${res.status}.`,
        );
      } else if (payload && "status" in payload) {
        setResult(payload);
      }
    } catch {
      setRequestError("Network error while executing custom request.");
    } finally {
      busy.current = false;
      setIsRunning(false);
      if (turnstileSiteKey) {
        setCaptchaToken("");
        setTurnstileResetKey((prev) => prev + 1);
      }
    }
  };

  const handleDownloadReport = () => {
    if (!result) return;
    const reportPayload = buildCustomReport(result);
    const blob = new Blob([serializeReport(reportPayload, collectSecrets({ authValue, headers, queryParams, url, body }))], {
      type: "application/json",
    });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "custom-api-test-report.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const handleCopyReport = async () => {
    if (!result) return;
    const reportPayload = buildCustomReport(result);
    const copied = await copyTextToClipboard(serializeReport(reportPayload, collectSecrets({ authValue, headers, queryParams, url, body })));
    setCopyReportStatus(copied ? "copied" : "error");
    window.setTimeout(() => {
      setCopyReportStatus("idle");
    }, 2000);
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Custom API Mode
        </h1>
        <p className="text-sm text-muted-foreground">
          Import a cURL command or compose a custom HTTPS request. Our server forwards credentials to the destination you choose. Use a disposable test key.
        </p>
      </header>

      <section
        aria-labelledby="custom-form-heading"
        className="space-y-6 rounded-xl border border-border bg-card p-5 sm:p-6"
      >
        <details className="group rounded-lg border border-border bg-muted/20">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-3.5 text-sm font-medium text-foreground select-none hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <span className="inline-flex items-center gap-2">
              <Terminal aria-hidden="true" className="size-4 text-primary" />
              <span>Import from cURL (Parsed Safely, Never Executed)</span>
            </span>
            <Badge variant="outline" className="w-fit gap-1.5 text-[11px]">
              <KeyRound aria-hidden="true" className="size-3" />
              <span>HTTPS:443 &middot; DNS-pinned SSRF guard</span>
            </Badge>
          </summary>

          <div className="space-y-2 border-t border-border p-3.5">
            <label htmlFor="curl-paste-input" className="visually-hidden">
              Paste cURL command
            </label>
            <textarea
              id="curl-paste-input"
              autoComplete="off" spellCheck={false}
              rows={3}
              value={curlInput}
              onChange={(e) => setCurlInput(e.target.value)}
              placeholder={
                'curl -X POST "https://api.example.com/v1/echo" -H "Authorization: Bearer YOUR_TOKEN" -d \'{"hello":"world"}\''
              }
              className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleImportCurl}
                disabled={isRunning || !curlInput.trim()}
              >
                Import cURL
              </Button>
              {curlSuccess && (
                <p
                  role="status"
                  aria-live="polite"
                  className="text-xs text-emerald-700 dark:text-emerald-400"
                >
                  {curlSuccess}
                </p>
              )}
              {curlError && (
                <p role="alert" className="text-xs text-destructive">
                  {curlError}
                </p>
              )}
            </div>
          </div>
        </details>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="custom-form-heading"
              className="text-lg font-semibold tracking-tight"
            >
              Custom HTTP API Request
            </h2>
            <p className="text-xs text-muted-foreground">
              Rate limit: 10 requests / 10 minutes per IP &middot; No cookies,
              multipart uploads, private IPs, or auto-redirects.
            </p>
          </div>
          {!turnstileSiteKey && (
            <Badge variant="secondary" className="w-fit text-xs">
              {missingVerification ? "Verification unavailable. Try again later." : "Local development only. Verification disabled."}
            </Badge>
          )}
        </div>

        <form onSubmit={handleRunRequest} autoComplete="off" className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="custom-name"
                className="block text-sm font-medium text-foreground"
              >
                Request Name
              </label>
              <Input
                id="custom-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                className="h-11"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="custom-method"
                className="block text-sm font-medium text-foreground"
              >
                Method
              </label>
              <select
                id="custom-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as CustomHttpMethod)}
                className="h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm leading-normal text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="custom-auth-type"
                className="block text-sm font-medium text-foreground"
              >
                Auth Type
              </label>
              <select
                id="custom-auth-type"
                value={authType}
                onChange={(e) => {
                  const next = e.target.value as CustomAuthType;
                  setAuthType(next);
                  setAuthValue("");
                  setShowAuthValue(false);
                  setAuthHeaderName(next === "query_param" ? "api_key" : next === "api_key_header" ? "x-api-key" : "Authorization");
                }}
                className="h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm leading-normal text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="none">None</option>
                <option value="bearer">Bearer Token</option>
                <option value="api_key_header">Custom Header</option>
                <option value="query_param">Query Parameter</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="custom-url"
              className="block text-sm font-medium text-foreground"
            >
              Target HTTPS URL (Port 443 only)
            </label>
            <Input
              id="custom-url"
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.example.com/v1/models"
              className="h-11 font-mono text-sm"
            />
          </div>

          {urlWarning && (
            <p role="note" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              Query values travel in the destination URL and may be logged. Prefer header authentication.
            </p>
          )}
          {authType !== "none" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {authType !== "bearer" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-auth-name"
                    className="block text-sm font-medium text-foreground"
                  >
                    {authType === "query_param"
                      ? "Query Param Name"
                      : "Header Name"}
                  </label>
                  <Input
                    id="custom-auth-name"
                    value={authHeaderName}
                    onChange={(e) => setAuthHeaderName(e.target.value)}
                    placeholder={
                      authType === "query_param" ? "api_key" : "x-api-key"
                    }
                    className="h-11 font-mono text-sm"
                  />
                </div>
              )}

              <div
                className={`space-y-1.5 ${authType === "bearer" ? "sm:col-span-2" : ""}`}
              >
                <label
                  htmlFor="custom-auth-value"
                  className="block text-sm font-medium text-foreground"
                >
                  Auth value
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id="custom-auth-value"
                    type={showAuthValue ? "text" : "password"}
                    value={authValue}
                    onChange={(e) => setAuthValue(e.target.value)}
                    placeholder="Paste token or API key..."
                    autoComplete="off"
                    spellCheck={false}
                    className="h-11 font-mono text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-lg"
                    onClick={() => setShowAuthValue((prev) => !prev)}
                    aria-pressed={showAuthValue}
                    aria-label={showAuthValue ? "Hide auth value" : "Show auth value"}
                    className="h-11 w-11 shrink-0"
                  >
                    {showAuthValue ? (
                      <EyeOff aria-hidden="true" />
                    ) : (
                      <Eye aria-hidden="true" />
                    )}
                  </Button>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Use a key you can rotate. Test results may consume your quota.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-foreground">
                  Extra Headers
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setHeaders((prev) => [...prev, { key: "", value: "" }])
                  }
                >
                  <Plus aria-hidden="true" />
                  <span>Add header</span>
                </Button>
              </div>
              {headers.map((row, idx) => (
                <div key={idx} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 max-sm:[&>input:first-child]:col-span-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <Input
                    aria-label={`Header ${idx + 1} name`}
                    placeholder="Header-Name"
                    value={row.key}
                    onChange={(e) =>
                      setHeaders((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, key: e.target.value } : item,
                        ),
                      )
                    }
                    className="font-mono text-xs"
                  />
                  <Input
                    aria-label={`Header ${idx + 1} value`}
                    placeholder="Value"
                    type={sensitiveField(row.key) ? "password" : "text"}
                    spellCheck={false}
                    autoComplete="off"
                    value={row.value}
                    onChange={(e) =>
                      setHeaders((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: e.target.value } : item,
                        ),
                      )
                    }
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove header ${idx + 1}`}
                    onClick={() =>
                      setHeaders((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-foreground">
                  Query Parameters
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setQueryParams((prev) => [...prev, { key: "", value: "" }])
                  }
                >
                  <Plus aria-hidden="true" />
                  <span>Add param</span>
                </Button>
              </div>
              {queryParams.map((row, idx) => (
                <div key={idx} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 max-sm:[&>input:first-child]:col-span-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <Input
                    aria-label={`Query param ${idx + 1} name`}
                    placeholder="param"
                    value={row.key}
                    onChange={(e) =>
                      setQueryParams((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, key: e.target.value } : item,
                        ),
                      )
                    }
                    className="font-mono text-xs"
                  />
                  <Input
                    aria-label={`Query param ${idx + 1} value`}
                    placeholder="value"
                    type={sensitiveField(row.key) ? "password" : "text"}
                    spellCheck={false}
                    autoComplete="off"
                    value={row.value}
                    onChange={(e) =>
                      setQueryParams((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: e.target.value } : item,
                        ),
                      )
                    }
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove param ${idx + 1}`}
                    onClick={() =>
                      setQueryParams((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="custom-body"
              className="block text-sm font-medium text-foreground"
            >
              JSON or Text Body {method === "GET" ? "(disabled on GET)" : "(max 64 KB)"}
            </label>
            <textarea
              id="custom-body"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={method === "GET"}
              placeholder='{"model": "...", "input": "hello"}'
              className="w-full rounded-lg border border-input bg-transparent px-3 py-2 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          {turnstileSiteKey && (
            <div className="space-y-2">
              <TurnstileWidget
                key={turnstileResetKey}
                siteKey={turnstileSiteKey}
                onToken={setCaptchaToken}
                onExpire={() => setCaptchaToken("")}
                onError={() => setCaptchaToken("")}
              />
              {isTurnstileSubmitBlocked(turnstileSiteKey, captchaToken) && (
                <p className="text-xs text-muted-foreground">
                  {TURNSTILE_VERIFY_PROMPT}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="submit"
              size="lg"
              disabled={
                isRunning ||
                missingVerification ||
                !url.trim() ||
                isTurnstileSubmitBlocked(turnstileSiteKey, captchaToken)
              }
              className="min-h-11 gap-2 px-5"
            >
              {isRunning ? (
                <>
                  <Loader2 aria-hidden="true" className="animate-spin" />
                  <span>Running request...</span>
                </>
              ) : (
                <>
                  <Play aria-hidden="true" />
                  <span>Run request</span>
                </>
              )}
            </Button>

            {result && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={!result}
                  onClick={handleCopyReport}
                  className="min-h-11 gap-2"
                >
                  {copyReportStatus === "copied" ? (
                    <>
                      <Check aria-hidden="true" className="text-emerald-600" />
                      <span>Copied!</span>
                    </>
                  ) : copyReportStatus === "error" ? (
                    <>
                      <AlertCircle aria-hidden="true" className="text-destructive" />
                      <span>Copy failed</span>
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden="true" />
                      <span>Copy report</span>
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handleDownloadReport}
                  className="min-h-11 gap-2"
                >
                  <Download aria-hidden="true" />
                  <span>Download JSON report</span>
                </Button>
                <span className="visually-hidden" role="status" aria-live="polite">
                  {copyReportStatus === "copied"
                    ? "Report copied to clipboard."
                    : copyReportStatus === "error"
                      ? "Failed to copy report."
                      : ""}
                </span>
              </div>
            )}
          </div>
        </form>

        {requestError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>{requestError}</p>
          </div>
        )}
      </section>

      {result && (
        <section
          aria-labelledby="custom-result-heading"
          className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h2
                id="custom-result-heading"
                className="text-lg font-semibold tracking-tight"
              >
                {result.name}
              </h2>
              <p className="font-mono text-xs text-muted-foreground">
                {result.method} {result.targetOrigin}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={result.status} />
              <Badge variant="outline" className="font-mono">
                HTTP {result.httpStatus ?? "—"}
              </Badge>
              <Badge variant="secondary" className="font-mono">
                {result.latencyMs} ms
              </Badge>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-foreground">
            <span className="font-medium text-muted-foreground">Reason: </span>
            {result.reason}
          </p>

          {result.redirectLocation && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-600/35 bg-amber-500/10 p-3 text-xs">
              <span className="font-mono break-all text-foreground">
                Redirect Location: {result.redirectLocation}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setUrl(result.redirectLocation!)}
                className="gap-1.5"
              >
                <span>Load redirect target</span>
                <ArrowUpRight aria-hidden="true" />
              </Button>
            </div>
          )}

          {result.preview && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground uppercase">
                Body Preview
              </p>
              <p className="rounded-md border border-border bg-muted/30 p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                {result.preview}
              </p>
            </div>
          )}

          <Separator />

          <details className="group rounded-lg border border-border bg-muted/20">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-medium text-foreground select-none hover:bg-muted/40">
              <span>
                Redacted Response Headers (
                {Object.keys(result.responseHeaders).length})
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
              />
            </summary>
            <pre className="max-h-60 overflow-x-auto border-t border-border p-3 font-mono text-xs text-muted-foreground">
              {JSON.stringify(result.responseHeaders, null, 2)}
            </pre>
          </details>

          <details className="group rounded-lg border border-border bg-muted/20">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-medium text-foreground select-none hover:bg-muted/40">
              <span>Raw redacted response body</span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
              />
            </summary>
            <pre className="max-h-72 overflow-x-auto border-t border-border p-3 font-mono text-xs text-muted-foreground">
              {typeof result.rawBodyRedacted === "string"
                ? result.rawBodyRedacted
                : JSON.stringify(result.rawBodyRedacted, null, 2) ?? "null"}
            </pre>
          </details>
        </section>
      )}
    </div>
  );
}
