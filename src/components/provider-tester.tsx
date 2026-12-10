"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileAudio,
  FileImage,
  FileVideo,
  HelpCircle,
  KeyRound,
  Loader2,
  Play,
  ShieldAlert,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  isTurnstileSubmitBlocked,
  TURNSTILE_VERIFY_PROMPT,
  TurnstileWidget,
} from "@/components/turnstile-widget";
import {
  buildProviderReport,
  copyTextToClipboard,
  serializeReport,
} from "@/lib/report";
import type {
  Capability,
  Provider,
  PublicSampleAsset,
  SamplePrompt,
} from "@/lib/supabase/types";
import type { TestStatus } from "@/lib/test-engine/status";

const PHASE4_ENABLED_KEYS = new Set([
  "list_models",
  "text",
  "reasoning",
  "vision",
  "stt",
  "embeddings",
  "translation",
  "image_generation",
  "tts",
  "video_generation",
  "video_understanding",
]);

const DEFAULT_FALLBACK_PROMPT =
  "Reply in one short sentence confirming you received this test prompt.";
const POLL_INTERVAL_MS = 6000;

export interface ClientMediaPreview {
  kind: "image" | "audio" | "video";
  mime: string;
  byteLength: number;
  dataUrl: string | null;
}

export interface ClientTestResult {
  capability: string;
  status: TestStatus;
  httpStatus: number | null;
  latencyMs: number;
  modelUsed: string | null;
  endpointUsed: string | null;
  preview: string;
  reason: string;
  rawResponseRedacted: unknown;
  expectedText?: string | null;
  receivedTranscript?: string | null;
  transcriptOverlap?: number | null;
  transcriptThreshold?: number | null;
  mediaPreview?: ClientMediaPreview | null;
  jobId?: string | null;
  maxWaitMs?: number | null;
}

interface ProviderTesterProps {
  provider: Provider;
  capabilities: Capability[];
  samplePrompts: SamplePrompt[];
  sampleAssets: PublicSampleAsset[];
  turnstileSiteKey?: string | null;
}

function AssetIcon({ assetType }: { assetType: Capability["asset_type"] }) {
  switch (assetType) {
    case "image":
      return <FileImage aria-hidden="true" />;
    case "audio":
      return <FileAudio aria-hidden="true" />;
    case "video":
      return <FileVideo aria-hidden="true" />;
    default:
      return null;
  }
}

function TestStatusBadge({ status }: { status: TestStatus }) {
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
    case "FAIL":
      return (
        <Badge
          variant="outline"
          className="border-destructive/40 bg-destructive/15 text-destructive"
        >
          <XCircle aria-hidden="true" />
          <span>FAIL</span>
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
    case "QUEUED":
      return (
        <Badge variant="secondary">
          <Clock aria-hidden="true" />
          <span>QUEUED</span>
        </Badge>
      );
    case "RUNNING":
      return (
        <Badge variant="default">
          <Loader2 aria-hidden="true" className="animate-spin" />
          <span>RUNNING</span>
        </Badge>
      );
  }
}

function getExecutionOrder(key: string): number {
  const order: Record<string, number> = {
    list_models: 0,
    text: 1,
    reasoning: 2,
    embeddings: 3,
    translation: 4,
    vision: 5,
    stt: 6,
    video_understanding: 7,
    tts: 8,
    image_generation: 9,
    video_generation: 10,
  };
  return order[key] ?? 20;
}

function getConfiguredModelLabel(cap: Capability): string | null {
  if (cap.model_selection?.default_model) {
    return cap.model_selection.default_model;
  }
  const tplModel = cap.request_template?.model;
  if (typeof tplModel === "string" && !tplModel.includes("{{model}}")) {
    return tplModel;
  }
  return null;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export function ProviderTester({
  provider,
  capabilities,
  samplePrompts,
  sampleAssets,
  turnstileSiteKey = null,
}: ProviderTesterProps) {
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [selectedPromptId, setSelectedPromptId] = useState<string>(
    samplePrompts[0]?.id ?? "custom",
  );
  const [promptText, setPromptText] = useState<string>(
    samplePrompts[0]?.prompt ?? DEFAULT_FALLBACK_PROMPT,
  );
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [runningKeys, setRunningKeys] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isPollingAsync, setIsPollingAsync] = useState(false);
  const [resultsByKey, setResultsByKey] = useState<
    Record<string, ClientTestResult>
  >({});
  const [requestError, setRequestError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>("");
  const [showCostConfirm, setShowCostConfirm] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string>("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [copiedErrorKey, setCopiedErrorKey] = useState<string | null>(null);
  const [copyReportStatus, setCopyReportStatus] = useState<
    "idle" | "copied" | "error"
  >("idle");

  const cancelRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      abortControllerRef.current?.abort();
    };
  }, []);

  const enabledCapabilities = useMemo(
    () =>
      capabilities.filter(
        (cap) =>
          PHASE4_ENABLED_KEYS.has(cap.key) && Boolean(cap.method && cap.path),
      ),
    [capabilities],
  );

  const costlyCapabilities = useMemo(
    () => capabilities.filter((cap) => cap.cost_warning),
    [capabilities],
  );

  const selectedCostlyCapabilities = useMemo(
    () =>
      costlyCapabilities.filter(
        (cap) =>
          selectedKeys.includes(cap.key) && Boolean(cap.method && cap.path),
      ),
    [costlyCapabilities, selectedKeys],
  );

  const assetByType = useMemo(() => {
    const map = new Map<"image" | "audio" | "video", PublicSampleAsset>();
    for (const asset of sampleAssets) {
      if (!map.has(asset.type)) {
        map.set(asset.type, asset);
      }
    }
    return map;
  }, [sampleAssets]);

  const relevantAssets = useMemo(() => {
    const neededTypes = new Set<"image" | "audio" | "video">();
    for (const cap of enabledCapabilities) {
      if (
        cap.asset_type === "image" ||
        cap.asset_type === "audio" ||
        cap.asset_type === "video"
      ) {
        neededTypes.add(cap.asset_type);
      }
    }
    return sampleAssets.filter((asset) => neededTypes.has(asset.type));
  }, [enabledCapabilities, sampleAssets]);

  const groupedPrompts = useMemo(() => {
    const groups = new Map<string, SamplePrompt[]>();
    for (const item of samplePrompts) {
      const existing = groups.get(item.category) ?? [];
      existing.push(item);
      groups.set(item.category, existing);
    }
    return Array.from(groups.entries());
  }, [samplePrompts]);

  const orderedResults = useMemo(() => {
    return capabilities
      .map((cap) => resultsByKey[cap.key])
      .filter((res): res is ClientTestResult => Boolean(res));
  }, [capabilities, resultsByKey]);

  const handleToggleCapability = (key: string, checked: boolean) => {
    setSelectedKeys((prev) => {
      if (checked) {
        return prev.includes(key) ? prev : [...prev, key];
      }
      return prev.filter((item) => item !== key);
    });
  };

  const handleSelectFreeishChecks = () => {
    setSelectedKeys(
      enabledCapabilities
        .filter((cap) => !cap.cost_warning)
        .map((cap) => cap.key),
    );
  };

  const handleClearSelection = () => {
    setSelectedKeys([]);
  };

  const handleSamplePromptChange = (promptId: string) => {
    setSelectedPromptId(promptId);
    if (promptId === "custom") return;
    const match = samplePrompts.find((item) => item.id === promptId);
    if (match) {
      setPromptText(match.prompt);
    }
  };

  const handleCancelAsync = () => {
    cancelRef.current = true;
    abortControllerRef.current?.abort();
    setIsPollingAsync(false);
    setStatusAnnouncement("Async job polling cancelled by user.");
  };

  const executeSelectedTests = async () => {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey || selectedKeys.length === 0 || isRunning) {
      return;
    }

    const keysToRun = [...selectedKeys].sort(
      (a, b) => getExecutionOrder(a) - getExecutionOrder(b),
    );

    cancelRef.current = false;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsRunning(true);
    setRequestError(null);
    setRunningKeys(keysToRun);
    setStatusAnnouncement(
      `Running ${keysToRun.length} capability test${keysToRun.length === 1 ? "" : "s"} for ${provider.name}.`,
    );

    let completedCount = 0;

    for (const capabilityKey of keysToRun) {
      if (cancelRef.current) break;

      try {
        const res = await fetch("/api/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            providerSlug: provider.slug,
            capabilityKey,
            apiKey: trimmedKey,
            captchaToken: captchaToken || undefined,
            prompt:
              capabilityKey === "list_models" ||
              capabilityKey === "vision" ||
              capabilityKey === "stt" ||
              capabilityKey === "video_understanding"
                ? undefined
                : promptText.trim() || DEFAULT_FALLBACK_PROMPT,
          }),
        });

        if (res.status === 429) {
          const retryAfter = res.headers.get("Retry-After");
          const payload = (await res.json().catch(() => null)) as {
            error?: string;
            retryAfterSeconds?: number;
          } | null;
          const waitSeconds =
            retryAfter ?? String(payload?.retryAfterSeconds ?? 60);
          setRequestError(
            payload?.error ??
              `Rate limit reached (HTTP 429). Please wait ${waitSeconds} seconds.`,
          );
          setResultsByKey((prev) => ({
            ...prev,
            [capabilityKey]: {
              capability: capabilityKey,
              status: "RATE_LIMITED",
              httpStatus: 429,
              latencyMs: 0,
              modelUsed: null,
              endpointUsed: null,
              preview: "",
              reason: `Rate limit exceeded. Retry after ${waitSeconds}s.`,
              rawResponseRedacted: payload,
            },
          }));
          setRunningKeys([]);
          break;
        }

        const payload = (await res.json().catch(() => null)) as
          | ClientTestResult
          | { error?: string }
          | null;

        if (!res.ok) {
          const message =
            payload && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : `Test request failed with HTTP ${res.status}.`;
          setResultsByKey((prev) => ({
            ...prev,
            [capabilityKey]: {
              capability: capabilityKey,
              status: "FAIL",
              httpStatus: res.status,
              latencyMs: 0,
              modelUsed: null,
              endpointUsed: null,
              preview: "",
              reason: message,
              rawResponseRedacted: payload,
            },
          }));
        } else if (payload && "status" in payload) {
          setResultsByKey((prev) => ({
            ...prev,
            [capabilityKey]: payload,
          }));

          // Async polling loop for QUEUED / RUNNING jobs
          if (
            (payload.status === "QUEUED" || payload.status === "RUNNING") &&
            payload.jobId
          ) {
            setIsPollingAsync(true);
            const maxWaitMs = payload.maxWaitMs ?? 120_000;
            const startedPollingAt = Date.now();
            let currentResult = payload;

            while (
              (currentResult.status === "QUEUED" ||
                currentResult.status === "RUNNING") &&
              !cancelRef.current
            ) {
              if (Date.now() - startedPollingAt >= maxWaitMs) {
                currentResult = {
                  ...currentResult,
                  status: "TIMEOUT",
                  reason: `Async job exceeded maximum wait time (${Math.round(maxWaitMs / 1000)}s).`,
                };
                setResultsByKey((prev) => ({
                  ...prev,
                  [capabilityKey]: currentResult,
                }));
                break;
              }

              await sleepWithAbort(POLL_INTERVAL_MS, controller.signal);
              if (cancelRef.current) break;

              const pollRes = await fetch("/api/test/status", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify({
                  providerSlug: provider.slug,
                  capabilityKey,
                  apiKey: trimmedKey,
                  jobId: currentResult.jobId,
                }),
              });

              const pollBody = (await pollRes.json().catch(() => null)) as
                | ClientTestResult
                | { error?: string }
                | null;

              if (!pollRes.ok) {
                const errMsg =
                  pollBody &&
                  "error" in pollBody &&
                  typeof pollBody.error === "string"
                    ? pollBody.error
                    : `Status poll failed with HTTP ${pollRes.status}.`;
                currentResult = {
                  ...currentResult,
                  status: "FAIL",
                  httpStatus: pollRes.status,
                  reason: errMsg,
                };
                setResultsByKey((prev) => ({
                  ...prev,
                  [capabilityKey]: currentResult,
                }));
                break;
              }

              if (pollBody && "status" in pollBody) {
                currentResult = pollBody;
                setResultsByKey((prev) => ({
                  ...prev,
                  [capabilityKey]: currentResult,
                }));
              }
            }

            if (cancelRef.current) {
              setResultsByKey((prev) => ({
                ...prev,
                [capabilityKey]: {
                  ...currentResult,
                  status: "FAIL",
                  reason: "Async polling cancelled by user.",
                },
              }));
            }
            setIsPollingAsync(false);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          setResultsByKey((prev) => ({
            ...prev,
            [capabilityKey]: {
              capability: capabilityKey,
              status: "FAIL",
              httpStatus: null,
              latencyMs: 0,
              modelUsed: null,
              endpointUsed: null,
              preview: "",
              reason: "Test cancelled by user.",
              rawResponseRedacted: null,
            },
          }));
        } else {
          setResultsByKey((prev) => ({
            ...prev,
            [capabilityKey]: {
              capability: capabilityKey,
              status: "FAIL",
              httpStatus: null,
              latencyMs: 0,
              modelUsed: null,
              endpointUsed: null,
              preview: "",
              reason: "Network request failed.",
              rawResponseRedacted: null,
            },
          }));
        }
      } finally {
        completedCount += 1;
        setRunningKeys((prev) => prev.filter((item) => item !== capabilityKey));
      }
    }

    setIsRunning(false);
    setIsPollingAsync(false);
    setRunningKeys([]);
    if (captchaToken) {
      setCaptchaToken("");
      setTurnstileResetKey((prev) => prev + 1);
    }
    setStatusAnnouncement(
      `Finished ${completedCount} of ${keysToRun.length} test${keysToRun.length === 1 ? "" : "s"}.`,
    );
  };

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!apiKey.trim() || selectedKeys.length === 0 || isRunning) return;

    if (selectedCostlyCapabilities.length > 0) {
      setShowCostConfirm(true);
      return;
    }

    await executeSelectedTests();
  };

  const handleConfirmCostlyRun = async () => {
    setShowCostConfirm(false);
    await executeSelectedTests();
  };

  const handleDownloadReport = () => {
    if (orderedResults.length === 0) return;

    const reportPayload = buildProviderReport(provider, orderedResults);
    const blob = new Blob([serializeReport(reportPayload)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${provider.slug}-api-test-report.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyReport = async () => {
    if (orderedResults.length === 0) return;

    const reportPayload = buildProviderReport(provider, orderedResults);
    const copied = await copyTextToClipboard(serializeReport(reportPayload));
    setCopyReportStatus(copied ? "copied" : "error");
    window.setTimeout(() => {
      setCopyReportStatus("idle");
    }, 2000);
  };

  const labelByKey = useMemo(() => {
    return new Map(capabilities.map((cap) => [cap.key, cap.label]));
  }, [capabilities]);

  const canSubmit =
    apiKey.trim().length > 0 && selectedKeys.length > 0 && !isRunning;

  const groupedCapabilities = useMemo(() => {
    const order = ["Text", "Vision", "Audio", "Generation", "Utilities"] as const;
    const buckets = new Map<string, Capability[]>(order.map((name) => [name, []]));
    for (const cap of capabilities) {
      let group: (typeof order)[number] = "Utilities";
      if (cap.key === "text" || cap.key === "reasoning" || cap.key === "embeddings") {
        group = "Text";
      } else if (cap.key === "vision" || cap.key === "video_understanding") {
        group = "Vision";
      } else if (cap.key === "stt" || cap.key === "tts") {
        group = "Audio";
      } else if (cap.key === "image_generation" || cap.key === "video_generation") {
        group = "Generation";
      }
      buckets.get(group)!.push(cap);
    }
    return order
      .map((name) => ({ name, items: buckets.get(name) ?? [] }))
      .filter((group) => group.items.length > 0);
  }, [capabilities]);

  const handleCopyError = async (result: ClientTestResult) => {
    const payload = [
      `Capability: ${result.capability}`,
      `Status: ${result.status} (HTTP ${result.httpStatus ?? "—"})`,
      `Reason: ${result.reason}`,
      result.rawResponseRedacted
        ? `Raw: ${JSON.stringify(result.rawResponseRedacted)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedErrorKey(result.capability);
      window.setTimeout(() => {
        setCopiedErrorKey((prev) => (prev === result.capability ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const renderCapabilityRow = (cap: Capability) => {
    const checkboxId = `cap-${cap.key}`;
    const needsConfirmation = !cap.method || !cap.path;
    const isEnabled = PHASE4_ENABLED_KEYS.has(cap.key) && !needsConfirmation;
    const isChecked = isEnabled && selectedKeys.includes(cap.key);
    const isRowLoading = runningKeys.includes(cap.key);
    const matchedAsset =
      cap.asset_type === "image" ||
      cap.asset_type === "audio" ||
      cap.asset_type === "video"
        ? assetByType.get(cap.asset_type)
        : undefined;
    const defaultModel = getConfiguredModelLabel(cap);

    return (
      <div
        key={cap.id}
        className={`flex flex-col gap-2.5 rounded-lg border p-3.5 transition-colors sm:flex-row sm:items-start sm:justify-between ${
          isEnabled
            ? isChecked
              ? "border-primary/45 bg-primary/5"
              : "border-border bg-background"
            : "border-border bg-background/50 opacity-85"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Checkbox
            id={checkboxId}
            disabled={!isEnabled || isRunning}
            checked={isChecked}
            onCheckedChange={(checked) =>
              handleToggleCapability(cap.key, checked === true)
            }
            aria-describedby={
              cap.confirmation_note ? `${checkboxId}-note` : undefined
            }
            className="mt-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor={checkboxId}
                className={`break-words text-sm font-semibold text-foreground ${
                  isEnabled ? "cursor-pointer" : "cursor-not-allowed"
                }`}
              >
                {cap.label}
              </label>
              <span className="font-mono text-[11px] text-muted-foreground">
                {cap.key}
              </span>
            </div>

            {cap.confirmation_note && (
              <p
                id={`${checkboxId}-note`}
                className="text-xs leading-relaxed text-amber-900 dark:text-amber-300"
              >
                {cap.confirmation_note}
              </p>
            )}

            <details className="group text-xs text-muted-foreground">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <ChevronDown
                  aria-hidden="true"
                  className="size-3.5 transition-transform group-open:rotate-180"
                />
                <span>Endpoint &amp; model details</span>
              </summary>
              <div className="mt-2 space-y-1 rounded-md border border-border/70 bg-muted/25 p-2.5 font-mono text-[11px]">
                {cap.method && cap.path ? (
                  <p className="break-all text-foreground">
                    {cap.method} {cap.host ? `https://${cap.host}` : ""}
                    {cap.path}
                  </p>
                ) : (
                  <p className="text-amber-900 dark:text-amber-300">
                    endpoint: null (needs confirmation)
                  </p>
                )}
                {defaultModel && <p>Default model: {defaultModel}</p>}
                {cap.fallback_endpoints && cap.fallback_endpoints.length > 0 && (
                  <p className="break-all">
                    404 fallback:{" "}
                    {cap.fallback_endpoints
                      .map((fb) => `${fb.method} ${fb.path}`)
                      .join(", ")}
                  </p>
                )}
                {cap.async_job && cap.poll_path && (
                  <p className="break-all">Poll path: {cap.poll_path}</p>
                )}
                {matchedAsset && (
                  <p>
                    Sample input: {matchedAsset.displayName} ({matchedAsset.type}
                    {matchedAsset.durationSec !== null
                      ? `, ${matchedAsset.durationSec}s`
                      : ""}
                    )
                  </p>
                )}
              </div>
            </details>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pl-7 sm:justify-end sm:pl-0">
          {isRowLoading && (
            <Badge variant="default">
              <Loader2 aria-hidden="true" className="animate-spin" />
              <span>Testing...</span>
            </Badge>
          )}

          {cap.cost_warning ? (
            <Badge
              variant="outline"
              className="border-amber-600/45 bg-amber-500/15 text-amber-900 dark:border-amber-400/45 dark:text-amber-300"
            >
              <Coins aria-hidden="true" />
              <span>May cost money</span>
            </Badge>
          ) : cap.asset_type !== null ? (
            <Badge
              variant="outline"
              className="border-amber-600/35 bg-amber-500/10 text-amber-900 dark:border-amber-400/35 dark:text-amber-300"
            >
              <Coins aria-hidden="true" />
              <span>May use paid quota</span>
            </Badge>
          ) : null}

          {cap.async_job && (
            <Badge variant="secondary">
              <Clock aria-hidden="true" />
              <span>Async start + poll</span>
            </Badge>
          )}

          {cap.asset_type && (
            <Badge variant="outline">
              <AssetIcon assetType={cap.asset_type} />
              <span>Asset: {cap.asset_type}</span>
            </Badge>
          )}

          {needsConfirmation && (
            <Badge
              variant="outline"
              className="border-amber-600/35 bg-amber-500/10 text-amber-900 dark:border-amber-400/35 dark:text-amber-300"
            >
              <HelpCircle aria-hidden="true" />
              <span>Needs confirmation</span>
            </Badge>
          )}

          {cap.source_url && (
            <a
              href={cap.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span>Docs</span>
              <ExternalLink aria-hidden="true" className="size-3" />
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <section
        aria-labelledby="test-runner-heading"
        className="space-y-6 rounded-xl border border-border bg-card p-5 sm:p-7"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2
              id="test-runner-heading"
              className="text-lg font-semibold tracking-tight"
            >
              1. Paste API Key &amp; Configure Prompt
            </h2>
            <p className="text-sm text-muted-foreground">
              Nothing runs unless you tick capabilities below. Keys stay in memory only.
            </p>
          </div>
          <Badge variant="outline" className="w-fit gap-1.5 py-1">
            <KeyRound aria-hidden="true" />
            <span>Key kept in React memory only</span>
          </Badge>
        </div>

        <form onSubmit={handleFormSubmit} autoComplete="off" className="space-y-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="provider-api-key"
                className="block text-sm font-medium text-foreground"
              >
                {provider.name} API Key
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="provider-api-key"
                  name="provider-api-key"
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Paste your API key for this session..."
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isRunning}
                  aria-describedby="api-key-security-note"
                  className="h-11 font-mono text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon-lg"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-pressed={showKey}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  disabled={isRunning}
                  className="h-11 w-11 shrink-0"
                >
                  {showKey ? (
                    <EyeOff aria-hidden="true" />
                  ) : (
                    <Eye aria-hidden="true" />
                  )}
                </Button>
                {apiKey.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    onClick={() => setApiKey("")}
                    aria-label="Clear API key from memory"
                    disabled={isRunning}
                    className="h-11 w-11 shrink-0"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </div>
              <p
                id="api-key-security-note"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                Use a key you can rotate. Test results may consume your quota.
                Never saved in localStorage, cookies, URLs, or our database, and
                redacted from every response and error.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="sample-prompt-select"
                className="block text-sm font-medium text-foreground"
              >
                Sample Test Prompt ({samplePrompts.length} presets)
              </label>
              <select
                id="sample-prompt-select"
                value={selectedPromptId}
                onChange={(e) => handleSamplePromptChange(e.target.value)}
                disabled={isRunning}
                className="h-10 w-full truncate rounded-lg border border-input bg-background px-3 py-2 text-sm leading-normal text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {groupedPrompts.map(([category, items]) => (
                  <optgroup key={category} label={category.toUpperCase()}>
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        [{item.category}] {item.prompt.slice(0, 72)}
                        {item.prompt.length > 72 ? "..." : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="custom">Custom prompt</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Used for <code>text</code>, <code>reasoning</code>, and{" "}
                <code>embeddings</code> checks.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="custom-prompt-input"
              className="block text-sm font-medium text-foreground"
            >
              Prompt Text (editable)
            </label>
            <textarea
              id="custom-prompt-input"
              rows={2}
              maxLength={2000}
              value={promptText}
              onChange={(e) => {
                setPromptText(e.target.value);
                setSelectedPromptId("custom");
              }}
              disabled={isRunning}
              placeholder={DEFAULT_FALLBACK_PROMPT}
              className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          {relevantAssets.length > 0 && (
            <details className="group rounded-lg border border-border bg-muted/20">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-3.5 text-sm font-medium text-foreground select-none hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <div className="flex items-center gap-2">
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                  <span>
                    Preview Server Sample Assets ({relevantAssets.length})
                  </span>
                </div>
                <Badge
                  variant="outline"
                  className="w-fit border-amber-600/35 bg-amber-500/10 text-amber-900 dark:border-amber-400/35 dark:text-amber-300"
                >
                  <Coins aria-hidden="true" />
                  <span>File-input tests may use paid quota</span>
                </Badge>
              </summary>

              <div className="grid grid-cols-1 gap-4 border-t border-border p-4 md:grid-cols-3">
                {relevantAssets.map((asset) => (
                  <div
                    key={asset.type}
                    className="space-y-3 rounded-lg border border-border bg-background p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AssetIcon assetType={asset.type} />
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {asset.displayName}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                        <Badge variant="secondary">{asset.type}</Badge>
                        {asset.durationSec !== null && (
                          <Badge variant="outline">{asset.durationSec}s</Badge>
                        )}
                      </div>
                    </div>

                    {asset.type === "image" ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/api/assets/image"
                          alt={asset.description}
                          width={320}
                          height={180}
                          className="aspect-video max-h-36 w-full rounded-md border border-border bg-black object-contain"
                        />
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {asset.description}
                        </p>
                      </>
                    ) : asset.type === "audio" ? (
                      <>
                        <audio
                          controls
                          preload="metadata"
                          src="/api/assets/audio"
                          aria-label={`Play ${asset.displayName}`}
                          className="w-full"
                        >
                          Your browser does not support audio playback.
                        </audio>
                        {asset.expectedText && (
                          <p className="rounded bg-muted/40 p-2 text-xs leading-relaxed text-muted-foreground">
                            <span className="font-medium text-foreground">
                              Expected speech:{" "}
                            </span>
                            {asset.expectedText}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <video
                          controls
                          preload="metadata"
                          playsInline
                          src="/api/assets/video"
                          aria-label={`Play ${asset.displayName}`}
                          className="aspect-video max-h-36 w-full rounded-md border border-border bg-black"
                        >
                          Your browser does not support video playback.
                        </video>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {asset.description}
                        </p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}

          <Separator />

          <fieldset className="space-y-4" disabled={isRunning}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <legend className="text-base font-semibold text-foreground">
                2. Pick Capabilities ({capabilities.length})
              </legend>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSelectFreeishChecks}
                  disabled={isRunning}
                >
                  Select all free-ish
                </Button>
                {selectedKeys.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearSelection}
                    disabled={isRunning}
                  >
                    Clear ({selectedKeys.length})
                  </Button>
                )}
              </div>
            </div>

            {costlyCapabilities.length > 0 && !turnstileSiteKey && (
              <p
                role="note"
                className="rounded-lg border border-amber-600/25 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground"
              >
                Dev-mode notice: Cloudflare Turnstile CAPTCHA is skipped in
                local dev because <code>TURNSTILE_*</code> env vars are unset.
              </p>
            )}

            <div className="space-y-3">
              {groupedCapabilities.map((group) => (
                <details
                  key={group.name}
                  open
                  className="group rounded-lg border border-border bg-muted/15"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-semibold text-foreground select-none hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    <span>
                      {group.name} ({group.items.length})
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <div className="space-y-2.5 border-t border-border p-3">
                    {group.items.map(renderCapabilityRow)}
                  </div>
                </details>
              ))}
            </div>
          </fieldset>

          <div className="space-y-2 pt-1">
            <h3 className="text-sm font-semibold text-foreground">
              3. Run Selected Tests
            </h3>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                size="lg"
                disabled={!canSubmit}
                className="min-h-11 gap-2 px-5"
              >
                {isRunning ? (
                  <>
                    <Loader2 aria-hidden="true" className="animate-spin" />
                    <span>Running tests...</span>
                  </>
                ) : (
                  <>
                    <Play aria-hidden="true" />
                    <span>Run tests</span>
                  </>
                )}
              </Button>

              {isPollingAsync && (
                <Button
                  type="button"
                  variant="destructive"
                  size="lg"
                  onClick={handleCancelAsync}
                  className="min-h-11 gap-2"
                >
                  <Square aria-hidden="true" />
                  <span>Cancel async job</span>
                </Button>
              )}

              {!isRunning && (
                <p className="text-xs text-muted-foreground">
                  {apiKey.trim().length === 0
                    ? "Enter an API key above to run tests."
                    : selectedKeys.length === 0
                      ? "Tick one or more capabilities to run."
                      : `Ready to test ${selectedKeys.length} ${selectedKeys.length === 1 ? "capability" : "capabilities"}.`}
                </p>
              )}
            </div>

            {orderedResults.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={orderedResults.length === 0}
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
                  <span>Download report</span>
                </Button>
              </div>
            )}
          </div>

          <div className="sticky bottom-3 z-30 flex items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-sm sm:hidden">
            <span className="text-xs font-medium text-foreground">
              {selectedKeys.length} selected
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={!canSubmit}
              className="min-h-10 gap-1.5 px-4"
            >
              {isRunning ? (
                <>
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  <span>Running...</span>
                </>
              ) : (
                <>
                  <Play aria-hidden="true" className="size-4" />
                  <span>Run ({selectedKeys.length})</span>
                </>
              )}
            </Button>
          </div>
        </form>

        {showCostConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="costly-confirm-title"
            aria-describedby="costly-confirm-desc"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setShowCostConfirm(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          >
            <div className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-card p-6 shadow-xl">
              <div className="flex items-start gap-3">
                <Coins
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-amber-600"
                />
                <div className="space-y-1">
                  <h3
                    id="costly-confirm-title"
                    className="text-base font-semibold text-foreground"
                  >
                    Confirm Costly API Tests
                  </h3>
                  <p
                    id="costly-confirm-desc"
                    className="text-sm text-muted-foreground"
                  >
                    The following selected capabilities may incur real provider
                    charges on your API key. Smallest documented outputs and
                    cheapest models will be used:
                  </p>
                </div>
              </div>

              <ul className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
                {selectedCostlyCapabilities.map((cap) => (
                  <li
                    key={cap.key}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-medium text-foreground">
                      {cap.label}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {getConfiguredModelLabel(cap) ?? cap.key}
                    </span>
                  </li>
                ))}
              </ul>

              {turnstileSiteKey ? (
                <div className="space-y-2">
                  <TurnstileWidget
                    siteKey={turnstileSiteKey}
                    onToken={setCaptchaToken}
                    onExpire={() => setCaptchaToken("")}
                    onError={() => setCaptchaToken("")}
                    resetKey={turnstileResetKey}
                  />
                  {isTurnstileSubmitBlocked(turnstileSiteKey, captchaToken) && (
                    <p className="text-xs text-muted-foreground">
                      {TURNSTILE_VERIFY_PROMPT}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Local dev mode: Turnstile CAPTCHA is skipped because{" "}
                  <code>TURNSTILE_*</code> env vars are not configured.
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowCostConfirm(false);
                    setCaptchaToken("");
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={isTurnstileSubmitBlocked(
                    turnstileSiteKey,
                    captchaToken,
                  )}
                  onClick={handleConfirmCostlyRun}
                  className="gap-2"
                >
                  <Play aria-hidden="true" />
                  <span>Confirm &amp; Run Tests</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {requestError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>{requestError}</p>
          </div>
        )}

        <p role="status" aria-live="polite" className="visually-hidden">
          {statusAnnouncement}
        </p>
      </section>

      {orderedResults.length > 0 && (
        <section
          aria-labelledby="results-heading"
          className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-7"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2
                id="results-heading"
                className="text-lg font-semibold tracking-tight"
              >
                4. Test Results ({orderedResults.length})
              </h2>
              <p className="text-sm text-muted-foreground">
                Live redacted responses from {provider.name}. Keys and
                generated media are never saved or exported.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={orderedResults.length === 0}
                onClick={handleCopyReport}
                className="w-fit gap-1.5"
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
                size="sm"
                onClick={handleDownloadReport}
                className="w-fit gap-1.5"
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
          </div>

          <div className="space-y-4">
            {orderedResults.map((result) => (
              <article
                key={result.capability}
                aria-label={`Result for ${result.capability}`}
                className="space-y-4 rounded-lg border border-border bg-background p-4 sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-foreground">
                      {labelByKey.get(result.capability) ?? result.capability}
                    </h3>
                    <p className="font-mono text-xs text-muted-foreground">
                      capability: {result.capability}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <TestStatusBadge status={result.status} />
                    <Badge variant="outline" className="font-mono">
                      HTTP {result.httpStatus ?? "—"}
                    </Badge>
                    <Badge variant="secondary" className="font-mono">
                      {result.latencyMs} ms
                    </Badge>
                    {result.status !== "PASS" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopyError(result)}
                        aria-label={`Copy error details for ${result.capability}`}
                        className="h-7 gap-1 px-2 text-xs"
                      >
                        {copiedErrorKey === result.capability ? (
                          <>
                            <Check aria-hidden="true" className="size-3.5 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy aria-hidden="true" className="size-3.5" />
                            <span>Copy error</span>
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </div>

                {result.httpStatus !== null && result.httpStatus >= 500 && (
                  <p className="rounded-md border border-amber-600/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-950 dark:border-amber-400/30 dark:text-amber-200">
                    Provider error, not an issue with your key or this app.
                  </p>
                )}

                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <dt className="font-medium text-muted-foreground uppercase">
                      Model Used
                    </dt>
                    <dd className="mt-1 font-mono text-foreground">
                      {result.modelUsed ?? "N/A (no model parameter)"}
                    </dd>
                  </div>
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <dt className="font-medium text-muted-foreground uppercase">
                      Endpoint Used
                    </dt>
                    <dd className="mt-1 font-mono break-all text-foreground">
                      {result.endpointUsed ?? "N/A"}
                    </dd>
                  </div>
                </dl>

                <p className="text-sm leading-relaxed text-foreground">
                  <span className="font-medium text-muted-foreground">
                    Reason:{" "}
                  </span>
                  {result.reason}
                </p>

                {result.mediaPreview && (
                  <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
                    <p className="text-xs font-medium text-muted-foreground uppercase">
                      Generated Media Preview ({result.mediaPreview.mime},{" "}
                      {result.mediaPreview.byteLength.toLocaleString()} bytes)
                    </p>
                    {result.mediaPreview.dataUrl ? (
                      result.mediaPreview.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={result.mediaPreview.dataUrl}
                          alt={`Generated image preview for ${result.capability}`}
                          className="max-h-56 w-auto rounded-md border border-border object-contain"
                        />
                      ) : result.mediaPreview.kind === "audio" ? (
                        <audio
                          controls
                          src={result.mediaPreview.dataUrl}
                          className="w-full"
                        >
                          Your browser does not support audio playback.
                        </audio>
                      ) : (
                        <video
                          controls
                          playsInline
                          src={result.mediaPreview.dataUrl}
                          className="max-h-56 w-auto rounded-md border border-border bg-black"
                        >
                          Your browser does not support video playback.
                        </video>
                      )
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Valid {result.mediaPreview.mime} received (inline
                        preview omitted above 200 KB; never persisted).
                      </p>
                    )}
                  </div>
                )}

                {result.capability === "stt" &&
                  (result.expectedText ||
                    result.receivedTranscript !== undefined) && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-muted-foreground uppercase">
                          Transcript Comparison
                        </p>
                        {typeof result.transcriptOverlap === "number" && (
                          <Badge variant="outline" className="font-mono text-xs">
                            {Math.round(result.transcriptOverlap * 100)}% word
                            overlap (min{" "}
                            {Math.round(
                              (result.transcriptThreshold ?? 0.6) * 100,
                            )}
                            %)
                          </Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-md border border-border bg-muted/25 p-3">
                          <p className="text-[11px] font-medium text-muted-foreground uppercase">
                            Expected Spoken Text
                          </p>
                          <p className="mt-1 text-sm leading-relaxed text-foreground">
                            {result.expectedText ?? "Not configured"}
                          </p>
                        </div>
                        <div className="rounded-md border border-border bg-muted/25 p-3">
                          <p className="text-[11px] font-medium text-muted-foreground uppercase">
                            Received Transcript
                          </p>
                          <p className="mt-1 text-sm leading-relaxed text-foreground">
                            {result.receivedTranscript &&
                            result.receivedTranscript.length > 0
                              ? result.receivedTranscript
                              : "(empty / no transcript returned)"}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                {result.preview && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground uppercase">
                      Response Preview
                    </p>
                    <p className="rounded-md border border-border bg-muted/30 p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {result.preview}
                    </p>
                  </div>
                )}

                <details className="group rounded-lg border border-border bg-muted/20">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-medium text-foreground select-none hover:bg-muted/40">
                    <span>Raw redacted JSON</span>
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <pre className="max-h-72 overflow-x-auto border-t border-border p-3 font-mono text-xs text-muted-foreground">
                    {JSON.stringify(result.rawResponseRedacted, null, 2) ??
                      "null"}
                  </pre>
                </details>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
