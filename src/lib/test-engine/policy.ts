export const PHASE4_ENABLED_CAPABILITY_KEYS = [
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
] as const;

type Choice = { key: string; cost_warning: boolean };

export function selectable(cap: {
  key: string;
  method: string | null;
  path: string | null;
}) {
  return (
    Boolean(cap.method && cap.path) &&
    PHASE4_ENABLED_CAPABILITY_KEYS.some((key) => key === cap.key)
  );
}

export function needsVerification(cap: Choice) {
  return (
    cap.cost_warning ||
    ["embeddings", "tts", "image_generation", "video_generation"].includes(
      cap.key,
    )
  );
}

export function needsConsent(cap: Choice) {
  return cap.key !== "list_models" || needsVerification(cap);
}
