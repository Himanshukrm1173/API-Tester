export type TestStatus =
  | "PASS"
  | "FAIL"
  | "RATE_LIMITED"
  | "NO_ACCESS"
  | "NOT_SUPPORTED"
  | "TIMEOUT"
  | "QUEUED"
  | "RUNNING";

export interface StatusMappingInput {
  httpStatus: number | null;
  timedOut?: boolean;
  rulePassed?: boolean;
  truncatedLengthWithOutput?: boolean;
  providerDetail?: string | null;
  fallbackUsedFrom?: string | null;
}

export interface StatusMappingOutput {
  status: TestStatus;
  reason: string;
}

export function mapHttpStatusToResult(
  input: StatusMappingInput,
): StatusMappingOutput {
  const {
    httpStatus,
    timedOut,
    rulePassed,
    truncatedLengthWithOutput,
    providerDetail,
    fallbackUsedFrom,
  } = input;

  if (timedOut) {
    return {
      status: "TIMEOUT",
      reason: "Request timed out after 20 seconds.",
    };
  }

  if (httpStatus === 401 || httpStatus === 403) {
    return {
      status: "NO_ACCESS",
      reason: providerDetail
        ? `Invalid key or no permission (${providerDetail}).`
        : "Invalid key or no permission.",
    };
  }

  if (httpStatus === 404) {
    return {
      status: "NOT_SUPPORTED",
      reason: providerDetail
        ? `Endpoint or model not supported (${providerDetail}).`
        : "Endpoint or model not supported (HTTP 404).",
    };
  }

  if (httpStatus === 429) {
    return {
      status: "RATE_LIMITED",
      reason: providerDetail
        ? `Key is valid but throttled (${providerDetail}).`
        : "Key is valid but throttled (HTTP 429).",
    };
  }

  if (httpStatus !== null && httpStatus >= 500 && httpStatus <= 599) {
    return {
      status: "FAIL",
      reason: providerDetail
        ? `Provider error (HTTP ${httpStatus}: ${providerDetail}).`
        : `Provider error (HTTP ${httpStatus}).`,
    };
  }

  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300) {
    if (truncatedLengthWithOutput) {
      return {
        status: "PASS",
        reason:
          "Key works. Model hit the token limit before finishing; raise max_tokens for full output.",
      };
    }
    if (rulePassed) {
      return {
        status: "PASS",
        reason: fallbackUsedFrom
          ? `Succeeded via legacy fallback endpoint after HTTP 404 on ${fallbackUsedFrom}.`
          : "Capability verified with HTTP 200 and expected response shape.",
      };
    }
    return {
      status: "FAIL",
      reason:
        providerDetail ??
        `Provider returned HTTP ${httpStatus}, but the response did not match the expected schema.`,
    };
  }

  if (httpStatus !== null) {
    return {
      status: "FAIL",
      reason: providerDetail
        ? `Request failed with HTTP ${httpStatus}: ${providerDetail}`
        : `Request failed with HTTP ${httpStatus}.`,
    };
  }

  return {
    status: "FAIL",
    reason: providerDetail ?? "Request failed before receiving an HTTP response.",
  };
}
