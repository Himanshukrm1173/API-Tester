export interface ProviderSeed {
  slug: string;
  name: string;
  base_url: string;
  auth_type: "bearer" | "api_key_header" | "query_param" | "none";
  auth_header_name: string | null;
  docs_url: string;
  free_offer_type: "api_access" | "consumer_subscription" | "none";
  free_offer_note: string;
  offer_status:
    | "active"
    | "closed"
    | "conditional"
    | "paid_only"
    | "expired"
    | "unknown";
  source_url: string;
  last_verified: string;
  aliases: string[];
  category: string[];
  allowed_hosts: string[];
}

export interface CapabilitySeed {
  provider_slug: string;
  key: string;
  label: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | null;
  path: string | null;
  request_template: Record<string, unknown> | null;
  success_rule: Record<string, unknown> | null;
  cost_warning: boolean;
  asset_type: "image" | "audio" | "video" | "document" | null;
  async_job: boolean;
  poll_path: string | null;
  source_url: string | null;
  confirmation_note: string | null;
  host?: string | null;
  max_response_bytes?: number;
  max_wait_ms?: number | null;
  job_id_pattern?: string | null;
  fallback_endpoints?: Array<{
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    path: string;
    request_template: Record<string, unknown> | null;
    success_rule: Record<string, unknown> | null;
    source_url?: string | null;
  }> | null;
  model_selection?: Record<string, unknown> | null;
}

export interface TestAssetSeed {
  type: "image" | "audio" | "video";
  storage_path: string;
  local_file: string;
  duration_sec: number | null;
  mime: string;
  description: string;
  expected_text: string | null;
}

export interface SamplePromptSeed {
  category:
    | "factual"
    | "reasoning"
    | "decision-making"
    | "coding"
    | "summarization";
  prompt: string;
}

export const PROVIDERS_SEED: ProviderSeed[] = [
  {
    slug: "google-gemini",
    name: "Google Gemini (AI Studio)",
    base_url: "https://generativelanguage.googleapis.com",
    auth_type: "api_key_header",
    auth_header_name: "x-goog-api-key",
    docs_url: "https://aistudio.google.com/api-reference",
    free_offer_type: "api_access",
    free_offer_note:
      "Free Tier offers no-cost RPM/RPD API access on select models (gemini-3.8-flash, gemini-3.5-flash-lite, gemini-4-hydrogen, gemini-3.5-transcribe, gemini-3.8-flash-tts, gemini-embedding-2). Free-tier inputs may be used to improve Google products; paid billing removes training use and unlocks Nano Banana image and Gemini Omni video models.",
    offer_status: "active",
    source_url: "https://aistudio.google.com/docs/pricing",
    last_verified: "2026-12-09",
    aliases: ["gemini", "ai studio", "google ai", "palm"],
    category: ["llm", "speech", "image", "video", "embeddings"],
    allowed_hosts: ["generativelanguage.googleapis.com"],
  },
  {
    slug: "openai",
    name: "OpenAI",
    base_url: "https://api.openai.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://developers.openai.com/api/reference/overview",
    free_offer_type: "consumer_subscription",
    free_offer_note:
      "OpenAI API requires prepaid API billing. ChatGPT Free and ChatGPT Plus consumer subscriptions do NOT include an API key or API credits. Only paid ChatGPT Pro ($100-$500/mo) and eligible Business seats (7+ days old) can link to claim monthly API credits ($20-$500/mo) on platform.openai.com.",
    offer_status: "paid_only",
    source_url:
      "https://developers.openai.com/api/docs/guides/chatgpt-api-credits",
    last_verified: "2026-12-09",
    aliases: ["chatgpt", "gpt", "whisper", "dall-e", "sora"],
    category: ["llm", "speech", "image", "video", "embeddings"],
    allowed_hosts: ["api.openai.com"],
  },
  {
    slug: "sarvam",
    name: "Sarvam",
    base_url: "https://api.sarvam.ai",
    auth_type: "api_key_header",
    auth_header_name: "api-subscription-key",
    docs_url: "https://docs.sarvam.ai/api-reference/introduction",
    free_offer_type: "api_access",
    free_offer_note:
      "Every verified user receives INR 100 in universal free API credits upon signup (credits never expire and work across Chat V2, Saaras STT, Bulbul TTS, Translate, EmbeddingGemma 2, and Document AI).",
    offer_status: "active",
    source_url: "https://docs.sarvam.ai/api/getting-started/pricing",
    last_verified: "2026-12-09",
    aliases: ["sarvam ai", "saaras", "bulbul", "indic"],
    category: ["llm", "speech", "embeddings"],
    allowed_hosts: ["api.sarvam.ai"],
  },
  {
    slug: "nvidia-nim",
    name: "NVIDIA NIM",
    base_url: "https://integrate.api.nvidia.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.api.nvidia.com/nim/reference/llm-apis",
    free_offer_type: "api_access",
    free_offer_note:
      "Free rate-limited prototyping tier via the NVIDIA Developer Program (build.nvidia.com, nvapi- key, no credit card required) for testing and evaluation. Commercial production requires NVIDIA AI Enterprise or self-hosted NIM containers.",
    offer_status: "active",
    source_url: "https://docs.api.nvidia.com/nim/reference/llm-apis",
    last_verified: "2026-12-09",
    aliases: ["nvidia", "nim", "build.nvidia.com", "nvapi"],
    category: ["llm", "image", "video", "embeddings"],
    allowed_hosts: ["integrate.api.nvidia.com", "ai.api.nvidia.com"],
  },
  {
    slug: "groq",
    name: "Groq",
    base_url: "https://api.groq.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://console.groq.com/docs/overview",
    free_offer_type: "api_access",
    free_offer_note:
      "Free tier API access without credit card on select models (e.g., openai/gpt-oss-120b and openai/gpt-oss-20b at 30 RPM / 1,000 RPD; Whisper STT 20 RPM / 2,000 RPD).",
    offer_status: "active",
    source_url: "https://console.groq.com/docs/rate-limits",
    last_verified: "2026-12-10",
    aliases: ["groqcloud", "lpu", "console.groq.com"],
    category: ["llm", "speech"],
    allowed_hosts: ["api.groq.com"],
  },
  {
    slug: "cohere",
    name: "Cohere",
    base_url: "https://api.cohere.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.cohere.com/reference/about",
    free_offer_type: "api_access",
    free_offer_note:
      "Free Trial API keys allow 1,000 API calls per month (20 RPM for Chat and Speech-to-Text, 2,000 inputs/min for text Embed, 5 inputs/min for Embed Images, 5 RPM for EmbedJob; non-commercial evaluation).",
    offer_status: "active",
    source_url: "https://docs.cohere.com/docs/rate-limits",
    last_verified: "2026-12-10",
    aliases: ["cohere ai", "command", "aya", "embed-v4"],
    category: ["llm", "speech", "embeddings"],
    allowed_hosts: ["api.cohere.com"],
  },
  {
    slug: "cerebras",
    name: "Cerebras",
    base_url: "https://api.cerebras.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://inference-docs.cerebras.ai/introduction",
    free_offer_type: "api_access",
    free_offer_note:
      "One-time $5 promotional credit valid for 30 days after adding a verified payment method (no free tier without payment verification).",
    offer_status: "active",
    source_url: "https://inference-docs.cerebras.ai/get-started/rate-limits",
    last_verified: "2026-12-10",
    aliases: ["cerebras inference", "wafer-scale"],
    category: ["llm"],
    allowed_hosts: ["api.cerebras.ai"],
  },
  {
    slug: "sambanova",
    name: "SambaNova",
    base_url: "https://api.sambanova.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.sambanova.ai/",
    free_offer_type: "api_access",
    free_offer_note:
      "Free Tier API access without a payment method (rate-limited per model, e.g., Meta-Llama-3.1-8B-Instruct at 20 RPM / 20 RPD / 200k TPD).",
    offer_status: "active",
    source_url: "https://docs.sambanova.ai/",
    last_verified: "2026-12-10",
    aliases: ["sambanova cloud", "sambastudio", "rdu"],
    category: ["llm"],
    allowed_hosts: ["api.sambanova.ai"],
  },
  {
    slug: "fireworks",
    name: "Fireworks AI",
    base_url: "https://api.fireworks.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.fireworks.ai/api-reference/introduction",
    free_offer_type: "api_access",
    free_offer_note:
      "$1 in starter trial API credits for new accounts upon signup.",
    offer_status: "active",
    source_url: "https://fireworks.ai/pricing",
    last_verified: "2026-12-10",
    aliases: ["fireworks.ai", "fw"],
    category: ["llm", "embeddings"],
    allowed_hosts: ["api.fireworks.ai"],
  },
  {
    slug: "cloudflare-workers-ai",
    name: "Cloudflare Workers AI",
    base_url: "https://api.cloudflare.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://developers.cloudflare.com/workers-ai/",
    free_offer_type: "api_access",
    free_offer_note:
      "Free allocation of 10,000 Neurons per day (resets daily at 00:00 UTC). REST endpoints require your Cloudflare account_id in the URL path.",
    offer_status: "active",
    source_url: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
    last_verified: "2026-12-10",
    aliases: ["cloudflare", "workers ai", "cf workers ai"],
    category: ["llm", "speech", "image", "embeddings"],
    allowed_hosts: ["api.cloudflare.com"],
  },
  {
    slug: "elevenlabs",
    name: "ElevenLabs",
    base_url: "https://api.elevenlabs.io",
    auth_type: "api_key_header",
    auth_header_name: "xi-api-key",
    docs_url: "https://elevenlabs.io/docs/api-reference/introduction",
    free_offer_type: "api_access",
    free_offer_note:
      "Free tier grants 10,000 credits per month for API testing and personal non-commercial use (approx. 10 minutes of TTS or 15 minutes of Conversational AI).",
    offer_status: "active",
    source_url: "https://elevenlabs.io/docs/api-reference",
    last_verified: "2026-12-10",
    aliases: ["11labs", "eleven labs", "scribe"],
    category: ["speech"],
    allowed_hosts: ["api.elevenlabs.io"],
  },
  {
    slug: "assemblyai",
    name: "AssemblyAI",
    base_url: "https://api.assemblyai.com",
    auth_type: "api_key_header",
    auth_header_name: "Authorization",
    docs_url: "https://www.assemblyai.com/docs",
    free_offer_type: "api_access",
    free_offer_note:
      "$50 in free signup credits for Speech-to-Text and Audio Intelligence (LLM Gateway excluded). Requires raw API key in Authorization header without Bearer prefix.",
    offer_status: "active",
    source_url: "https://www.assemblyai.com/pricing",
    last_verified: "2026-12-10",
    aliases: ["assembly", "aai", "universal-2"],
    category: ["speech"],
    allowed_hosts: [
      "api.assemblyai.com",
      "api.eu.assemblyai.com",
      "llm-gateway.assemblyai.com",
      "llm-gateway.eu.assemblyai.com",
    ],
  },
  {
    slug: "deepgram",
    name: "Deepgram",
    base_url: "https://api.deepgram.com",
    auth_type: "api_key_header",
    auth_header_name: "Authorization",
    docs_url: "https://developers.deepgram.com/reference/deepgram-api-overview",
    free_offer_type: "api_access",
    free_offer_note:
      "$200 in free signup credits (no credit card required, does not expire) across Nova STT, Aura TTS, and Voice Agent APIs. Uses Authorization: Token <key>.",
    offer_status: "active",
    source_url: "https://deepgram.com/pricing",
    last_verified: "2026-12-10",
    aliases: ["nova-3", "aura", "dg"],
    category: ["speech"],
    allowed_hosts: ["api.deepgram.com"],
  },
  {
    slug: "stability-ai",
    name: "Stability AI",
    base_url: "https://api.stability.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://platform.stability.ai/docs/api-reference",
    free_offer_type: "api_access",
    free_offer_note:
      "25 free credits granted upon new account creation on platform.stability.ai for Stable Image and Stable Audio endpoints.",
    offer_status: "active",
    source_url: "https://platform.stability.ai/pricing",
    last_verified: "2026-12-10",
    aliases: ["stability", "stable diffusion", "sdxl", "sd3"],
    category: ["image", "video", "speech"],
    allowed_hosts: ["api.stability.ai"],
  },
  {
    slug: "voyage-ai",
    name: "Voyage AI",
    base_url: "https://api.voyageai.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.voyageai.com/reference/embeddings-api",
    free_offer_type: "api_access",
    free_offer_note:
      "First 200M tokens per flagship embedding model free (e.g., voyage-4-lite, voyage-4, voyage-4-large, voyage-code-4). Adding a payment method unlocks higher RPM/TPM.",
    offer_status: "active",
    source_url: "https://docs.voyageai.com/docs/pricing",
    last_verified: "2026-12-10",
    aliases: ["voyage", "voyageai"],
    category: ["embeddings"],
    allowed_hosts: ["api.voyageai.com"],
  },
  {
    slug: "jina-ai",
    name: "Jina AI",
    base_url: "https://api.jina.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://jina.ai/embeddings/",
    free_offer_type: "api_access",
    free_offer_note:
      "10 million free tokens for Embeddings and Reranker APIs under CC-BY-NC-4.0 (no credit card required for starter key).",
    offer_status: "active",
    source_url: "https://jina.ai/embeddings",
    last_verified: "2026-12-10",
    aliases: ["jina", "jina reader", "jina embeddings"],
    category: ["embeddings"],
    allowed_hosts: ["api.jina.ai", "r.jina.ai", "s.jina.ai"],
  },
  {
    slug: "ai21-labs",
    name: "AI21 Labs",
    base_url: "https://api.ai21.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.ai21.com/",
    free_offer_type: "api_access",
    free_offer_note:
      "$10 introductory credit valid for 3 months upon registration at studio.ai21.com.",
    offer_status: "active",
    source_url: "https://docs.ai21.com/",
    last_verified: "2026-12-10",
    aliases: ["ai21", "jamba", "maestro"],
    category: ["llm"],
    allowed_hosts: ["api.ai21.com"],
  },
  {
    slug: "openrouter",
    name: "OpenRouter",
    base_url: "https://openrouter.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://openrouter.ai/docs/quickstart",
    free_offer_type: "api_access",
    free_offer_note:
      "Free-tier :free model variants (and openrouter/free router) are documented as active, but exact numeric RPM/RPD caps on the limits page were not verified in full.",
    offer_status: "unknown",
    source_url: "https://openrouter.ai/docs/api/reference/limits",
    last_verified: "2026-12-10",
    aliases: ["open router", "or"],
    category: ["llm", "embeddings"],
    allowed_hosts: ["openrouter.ai"],
  },
  {
    slug: "mistral",
    name: "Mistral AI",
    base_url: "https://api.mistral.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.mistral.ai/api/",
    free_offer_type: "none",
    free_offer_note:
      "Official billing docs state Free mode returns HTTP 402 without prepaid credits while referencing a dynamic Experiment tier; free API credit eligibility is marked unknown.",
    offer_status: "unknown",
    source_url: "https://docs.mistral.ai/",
    last_verified: "2026-12-10",
    aliases: ["mistral ai", "la plateforme", "codestral", "pixtral"],
    category: ["llm", "embeddings"],
    allowed_hosts: ["api.mistral.ai"],
  },
  {
    slug: "deepseek",
    name: "DeepSeek",
    base_url: "https://api.deepseek.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://api-docs.deepseek.com/",
    free_offer_type: "none",
    free_offer_note:
      "Pay-as-you-go prepaid balance (returns HTTP 402 when insufficient). Balance docs show granted_balance support, but standing new-user free grant status is unconfirmed.",
    offer_status: "unknown",
    source_url: "https://api-docs.deepseek.com/quick_start/pricing",
    last_verified: "2026-12-10",
    aliases: ["deepseek-chat", "deepseek-r1", "deepseek v3"],
    category: ["llm"],
    allowed_hosts: ["api.deepseek.com"],
  },
  {
    slug: "xai",
    name: "xAI",
    base_url: "https://api.x.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.x.ai/docs/overview",
    free_offer_type: "api_access",
    free_offer_note:
      "Requires prepaid credits ($5 minimum top-up) per billing docs; rumored promotional or data-sharing credit tiers could not be confirmed on official billing pages.",
    offer_status: "unknown",
    source_url: "https://docs.x.ai/docs/billing",
    last_verified: "2026-12-10",
    aliases: ["grok", "x.ai"],
    category: ["llm", "image"],
    allowed_hosts: ["api.x.ai", "eu-west-1.api.x.ai"],
  },
  {
    slug: "replicate",
    name: "Replicate",
    base_url: "https://api.replicate.com",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://replicate.com/docs/reference/http",
    free_offer_type: "api_access",
    free_offer_note:
      "Allows limited initial runs without a card (throttled to 1 req/s, 6 req/min without billing); exact free prediction/credit quota is unpublished.",
    offer_status: "unknown",
    source_url: "https://replicate.com/docs/topics/billing",
    last_verified: "2026-12-10",
    aliases: ["replicate.com", "flux"],
    category: ["llm", "image", "video", "speech"],
    allowed_hosts: ["api.replicate.com"],
  },
  {
    slug: "huggingface",
    name: "Hugging Face Inference",
    base_url: "https://router.huggingface.co",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://huggingface.co/docs/inference-providers/index",
    free_offer_type: "none",
    free_offer_note:
      "Free tier includes $0/month in Inference Providers credits; pay-as-you-go or PRO ($9/mo) is required for hosted router inference.",
    offer_status: "closed",
    source_url: "https://huggingface.co/docs/inference-providers/pricing",
    last_verified: "2026-12-10",
    aliases: ["hf", "hugging face", "hf router", "hf inference"],
    category: ["llm", "embeddings"],
    allowed_hosts: ["router.huggingface.co"],
  },
  {
    slug: "together",
    name: "Together AI",
    base_url: "https://api.together.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.together.ai/reference/completions",
    free_offer_type: "none",
    free_offer_note:
      "No free API tier or signup credits; requires a minimum $15 initial credit purchase.",
    offer_status: "closed",
    source_url: "https://docs.together.ai/docs/billing",
    last_verified: "2026-12-10",
    aliases: ["together.ai", "together inference"],
    category: ["llm", "image", "embeddings"],
    allowed_hosts: ["api.together.ai", "us-api.together.ai"],
  },
  {
    slug: "anthropic",
    name: "Anthropic",
    base_url: "https://api.anthropic.com",
    auth_type: "api_key_header",
    auth_header_name: "x-api-key",
    docs_url: "https://platform.claude.com/docs/en/api/overview",
    free_offer_type: "none",
    free_offer_note:
      "No free API tier or trial credits; requires prepaid billing on Anthropic Console. Claude.ai Free/Pro consumer plans do not include API keys.",
    offer_status: "closed",
    source_url: "https://platform.claude.com/docs/en/api/overview",
    last_verified: "2026-12-10",
    aliases: ["claude", "anthropic api"],
    category: ["llm"],
    allowed_hosts: ["api.anthropic.com"],
  },
  {
    slug: "perplexity",
    name: "Perplexity",
    base_url: "https://api.perplexity.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.perplexity.ai/getting-started/overview",
    free_offer_type: "none",
    free_offer_note:
      "Free $5/month Perplexity Pro API credit program has been discontinued; Sonar and Search APIs require prepaid credits.",
    offer_status: "closed",
    source_url: "https://docs.perplexity.ai/getting-started/pricing",
    last_verified: "2026-12-10",
    aliases: ["pplx", "sonar", "perplexity sonar"],
    category: ["llm", "embeddings"],
    allowed_hosts: ["api.perplexity.ai"],
  },
  {
    slug: "github-models",
    name: "GitHub Models",
    base_url: "https://models.github.ai",
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.github.com/en/github-models",
    free_offer_type: "none",
    free_offer_note:
      "GitHub Models API and playground were permanently retired on July 30, 2026.",
    offer_status: "closed",
    source_url: "https://docs.github.com/en/github-models",
    last_verified: "2026-12-10",
    aliases: ["gh models", "azure ai github"],
    category: ["llm"],
    allowed_hosts: ["models.github.ai"],
  },
  {
    slug: "github-copilot",
    name: "GitHub Copilot",
    base_url: "https://github.com",
    auth_type: "none",
    auth_header_name: null,
    docs_url: "https://docs.github.com/en/copilot",
    free_offer_type: "consumer_subscription",
    free_offer_note:
      "Consumer/student IDE & GitHub.com subscription (Copilot Free tier and GitHub Education verified student Pro access). Does NOT provide a standalone REST API key for external apps.",
    offer_status: "active",
    source_url: "https://docs.github.com/en/copilot",
    last_verified: "2026-12-10",
    aliases: ["copilot", "github education", "github student pack"],
    category: ["llm"],
    allowed_hosts: ["github.com"],
  },
];

interface OpenAiCompatConfig {
  provider_slug: string;
  listPath: string;
  chatPath: string;
  defaultModel: string;
  sourceUrl: string;
  embeddingsPath?: string | null;
  embeddingsModel?: string;
  embeddingsSourceUrl?: string;
  maxTokens?: number;
}

function openAiCompatibleCapabilities(
  cfg: OpenAiCompatConfig,
): CapabilitySeed[] {
  const caps: CapabilitySeed[] = [
    {
      provider_slug: cfg.provider_slug,
      key: "list_models",
      label: "List Models",
      method: "GET",
      path: cfg.listPath,
      request_template: null,
      success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
      cost_warning: false,
      asset_type: null,
      async_job: false,
      poll_path: null,
      source_url: cfg.sourceUrl,
      confirmation_note: null,
    },
    {
      provider_slug: cfg.provider_slug,
      key: "text",
      label: "Text Generation",
      method: "POST",
      path: cfg.chatPath,
      request_template: {
        model: "{{model}}",
        messages: [{ role: "user", content: "{{prompt}}" }],
        max_tokens: cfg.maxTokens ?? 150,
      },
      success_rule: {
        status: [200],
        jsonPathExists: "choices[0].message.content",
      },
      cost_warning: false,
      asset_type: null,
      async_job: false,
      poll_path: null,
      source_url: cfg.sourceUrl,
      confirmation_note: null,
      model_selection: {
        source: "list_models",
        fallbackModel: cfg.defaultModel,
        modelArrayPath: "data",
        idField: "id",
      },
    },
  ];

  if (cfg.embeddingsPath && cfg.embeddingsModel) {
    caps.push({
      provider_slug: cfg.provider_slug,
      key: "embeddings",
      label: "Embeddings",
      method: "POST",
      path: cfg.embeddingsPath,
      request_template: {
        model: cfg.embeddingsModel,
        input: "{{prompt}}",
      },
      success_rule: {
        status: [200],
        jsonHasNonEmptyArray: "data[0].embedding",
      },
      cost_warning: false,
      asset_type: null,
      async_job: false,
      poll_path: null,
      source_url: cfg.embeddingsSourceUrl ?? cfg.sourceUrl,
      confirmation_note: null,
    });
  }

  return caps;
}

export const CAPABILITIES_SEED: CapabilitySeed[] = [
  // --- Google Gemini (AI Studio) ---
  {
    provider_slug: "google-gemini",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1beta/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "models" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/api-reference/models",
    confirmation_note: null,
    model_selection: {
      items_path: "models",
      id_field: "name",
      strip_prefix: "models/",
    },
  },
  {
    provider_slug: "google-gemini",
    key: "text",
    label: "Text Generation",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: {
      model: "{{model}}",
      input: "{{prompt}}",
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://aistudio.google.com/api-reference/interactions-api/create-interaction",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1beta/models/{{model}}:generateContent",
        request_template: {
          contents: [{ parts: [{ text: "{{prompt}}" }] }],
        },
        success_rule: {
          status: [200],
          jsonPathExists: "candidates[0].content.parts[0].text",
        },
        source_url:
          "https://aistudio.google.com/api-reference/generate-content/generate-content",
      },
    ],
    model_selection: {
      default_model: "gemini-3.5-flash-lite",
      preferred_models: [
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-3.6-flash",
        "gemini-4-hydrogen",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ],
      require_method: "generateContent",
      exclude_substrings: [
        "tts",
        "image",
        "embed",
        "transcribe",
        "omni",
        "live",
        "robotics",
        "computer-use",
      ],
    },
  },
  {
    provider_slug: "google-gemini",
    key: "reasoning",
    label: "Reasoning & Thinking",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: {
      model: "{{model}}",
      input: "{{prompt}}",
      generation_config: { thinking_summaries: "auto" },
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/docs/thinking",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1beta/models/{{model}}:generateContent",
        request_template: {
          contents: [{ parts: [{ text: "{{prompt}}" }] }],
        },
        success_rule: {
          status: [200],
          jsonPathExists: "candidates[0].content.parts[0].text",
        },
        source_url:
          "https://aistudio.google.com/api-reference/generate-content/generate-content",
      },
    ],
    model_selection: {
      default_model: "gemini-4-hydrogen",
      preferred_models: [
        "gemini-4-hydrogen",
        "gemini-3.8-flash",
        "gemini-3.6-flash",
        "gemini-3.5-flash-lite",
      ],
      require_method: "generateContent",
      exclude_substrings: [
        "tts",
        "image",
        "embed",
        "transcribe",
        "omni",
        "live",
        "robotics",
        "computer-use",
      ],
    },
  },
  {
    provider_slug: "google-gemini",
    key: "vision",
    label: "Vision (Image Understanding)",
    method: "POST",
    path: "/v1beta/models/{{model}}:generateContent",
    request_template: {
      contents: [
        {
          parts: [
            { text: "Describe this image in one sentence." },
            {
              inlineData: {
                mimeType: "{{asset_mime}}",
                data: "{{asset_base64}}",
              },
            },
          ],
        },
      ],
    },
    success_rule: {
      status: [200],
      jsonPathExists: "candidates[0].content.parts[0].text",
    },
    cost_warning: false,
    asset_type: "image",
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/docs/image-understanding",
    confirmation_note: null,
    model_selection: {
      default_model: "gemini-3.5-flash-lite",
      preferred_models: [
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-3.6-flash",
        "gemini-4-hydrogen",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ],
      require_method: "generateContent",
      exclude_substrings: [
        "tts",
        "image",
        "embed",
        "transcribe",
        "omni",
        "live",
        "robotics",
        "computer-use",
      ],
    },
  },
  {
    provider_slug: "google-gemini",
    key: "stt",
    label: "Speech-to-Text (Audio Understanding)",
    method: "POST",
    path: "/v1beta/models/{{model}}:generateContent",
    request_template: {
      contents: [
        {
          parts: [
            {
              text: "Transcribe only the exact spoken words in this audio clip with no commentary.",
            },
            {
              inlineData: {
                mimeType: "{{asset_mime}}",
                data: "{{asset_base64}}",
              },
            },
          ],
        },
      ],
    },
    success_rule: {
      status: [200],
      jsonPathExists: "candidates[0].content.parts[0].text",
    },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/docs/audio",
    confirmation_note: null,
    model_selection: {
      default_model: "gemini-3.5-flash-lite",
      preferred_models: [
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-3.6-flash",
        "gemini-4-hydrogen",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ],
      require_method: "generateContent",
      exclude_substrings: [
        "tts",
        "image",
        "embed",
        "transcribe",
        "omni",
        "live",
        "robotics",
        "computer-use",
      ],
    },
  },
  {
    provider_slug: "google-gemini",
    key: "tts",
    label: "Text-to-Speech (Gemini 3.8 Flash TTS)",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: {
      model: "gemini-3.8-flash-tts",
      input: [
        {
          type: "user_input",
          content: [{ type: "text", text: "Hello, API key audio check complete." }],
        },
      ],
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/docs/speech-generation",
    confirmation_note: null,
  },
  {
    provider_slug: "google-gemini",
    key: "embeddings",
    label: "Text Embeddings",
    method: "POST",
    path: "/v1beta/models/gemini-embedding-001:embedContent",
    request_template: {
      model: "models/gemini-embedding-001",
      content: { parts: [{ text: "{{prompt}}" }] },
    },
    success_rule: { status: [200], jsonPathExists: "embedding.values" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/api-reference/embeddings/embed-content",
    confirmation_note: null,
  },
  {
    provider_slug: "google-gemini",
    key: "image_generation",
    label: "Image Generation (Nano Banana)",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: {
      model: "gemini-3.1-flash-lite-image",
      input: [
        {
          type: "text",
          text: "A minimal geometric teal cube on a clean white background",
        },
      ],
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://aistudio.google.com/docs/image-generation",
    confirmation_note:
      "Imagen models are shut down; uses Nano Banana (paid tier only).",
  },
  {
    provider_slug: "google-gemini",
    key: "video_generation",
    label: "Video Generation (Gemini Omni Flash)",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: {
      model: "gemini-omni-1.2-flash",
      background: true,
      input: "A single teal sphere gently bouncing on a white grid.",
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: true,
    asset_type: null,
    async_job: true,
    poll_path: "/v1beta/interactions/{id}",
    source_url: "https://aistudio.google.com/docs/omni",
    confirmation_note:
      "Needs confirmation: Veo 3.1 Preview was shut down Oct 22, 2026; verify whether gemini-omni-1.2-flash supports background=true polling on /v1beta/interactions or runs synchronously.",
  },

  // --- OpenAI ---
  {
    provider_slug: "openai",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://developers.openai.com/api/reference/resources/models/methods/list",
    confirmation_note: null,
    model_selection: { items_path: "data", id_field: "id" },
  },
  {
    provider_slug: "openai",
    key: "text",
    label: "Text Generation (Responses API)",
    method: "POST",
    path: "/v1/responses",
    request_template: {
      model: "{{model}}",
      input: "{{prompt}}",
      max_output_tokens: 150,
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://developers.openai.com/api/reference/resources/responses/methods/create",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1/chat/completions",
        request_template: {
          model: "{{model}}",
          messages: [{ role: "user", content: "{{prompt}}" }],
          max_completion_tokens: 150,
        },
        success_rule: {
          status: [200],
          jsonPathExists: "choices[0].message.content",
        },
        source_url:
          "https://developers.openai.com/api/reference/resources/chat",
      },
    ],
    model_selection: {
      default_model: "gpt-6-luna",
      preferred_models: [
        "gpt-6-luna",
        "gpt-5.6-luna",
        "gpt-5.4-mini",
        "gpt-4.1-mini",
        "gpt-4o-mini",
        "gpt-4.1-nano",
        "gpt-6.2-sol",
        "gpt-5.4",
      ],
      include_prefixes: ["gpt-", "o3", "o4"],
      exclude_substrings: [
        "image",
        "audio",
        "transcribe",
        "tts",
        "realtime",
        "whisper",
        "search",
        "moderation",
        "embed",
        "codex",
      ],
    },
  },
  {
    provider_slug: "openai",
    key: "reasoning",
    label: "Reasoning (Responses API)",
    method: "POST",
    path: "/v1/responses",
    request_template: {
      model: "{{model}}",
      reasoning: { effort: "low" },
      input: "{{prompt}}",
      max_output_tokens: 250,
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://developers.openai.com/api/docs/guides/reasoning",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1/chat/completions",
        request_template: {
          model: "{{model}}",
          messages: [{ role: "user", content: "{{prompt}}" }],
          max_completion_tokens: 250,
        },
        success_rule: {
          status: [200],
          jsonPathExists: "choices[0].message.content",
        },
        source_url:
          "https://developers.openai.com/api/reference/resources/chat",
      },
    ],
    model_selection: {
      default_model: "gpt-6.1-terra",
      preferred_models: [
        "gpt-6.1-terra",
        "gpt-6.2-astra",
        "gpt-6-astra",
        "gpt-5.4",
        "o4-mini",
        "o3-mini",
        "gpt-6-luna",
      ],
      include_prefixes: ["gpt-", "o1", "o3", "o4"],
      exclude_substrings: [
        "image",
        "audio",
        "transcribe",
        "tts",
        "realtime",
        "whisper",
        "search",
        "moderation",
        "embed",
      ],
    },
  },
  {
    provider_slug: "openai",
    key: "vision",
    label: "Vision (Image Understanding)",
    method: "POST",
    path: "/v1/responses",
    request_template: {
      model: "{{model}}",
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "Describe this image in one sentence." },
            { type: "input_image", image_url: "{{asset_data_url}}" },
          ],
        },
      ],
      max_output_tokens: 120,
    },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: "image",
    async_job: false,
    poll_path: null,
    source_url: "https://developers.openai.com/api/docs/guides/images-vision",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1/chat/completions",
        request_template: {
          model: "{{model}}",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "Describe this image in one sentence." },
                {
                  type: "image_url",
                  image_url: { url: "{{asset_data_url}}" },
                },
              ],
            },
          ],
          max_completion_tokens: 120,
        },
        success_rule: {
          status: [200],
          jsonPathExists: "choices[0].message.content",
        },
        source_url:
          "https://developers.openai.com/api/reference/resources/chat",
      },
    ],
    model_selection: {
      default_model: "gpt-6-luna",
      preferred_models: [
        "gpt-6-luna",
        "gpt-5.6-luna",
        "gpt-5.4-mini",
        "gpt-4.1-mini",
        "gpt-4o-mini",
        "gpt-4.1-nano",
        "gpt-5.4",
      ],
      include_prefixes: ["gpt-", "o3", "o4"],
      exclude_substrings: [
        "image",
        "audio",
        "transcribe",
        "tts",
        "realtime",
        "whisper",
        "search",
        "moderation",
        "embed",
        "codex",
      ],
    },
  },
  {
    provider_slug: "openai",
    key: "stt",
    label: "Speech-to-Text (Audio Transcription)",
    method: "POST",
    path: "/v1/audio/transcriptions",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: { model: "{{model}}", response_format: "json" },
    },
    success_rule: { status: [200], jsonPathExists: "text" },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url:
      "https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create",
    confirmation_note: null,
    model_selection: {
      default_model: "gpt-transcribe",
      preferred_models: [
        "gpt-transcribe",
        "gpt-4o-transcribe",
        "gpt-4o-mini-transcribe",
        "whisper-1",
      ],
      include_prefixes: [
        "gpt-transcribe",
        "gpt-4o-transcribe",
        "gpt-4o-mini-transcribe",
        "whisper",
      ],
      exclude_substrings: ["realtime", "live", "diarize", "tts"],
    },
  },
  {
    provider_slug: "openai",
    key: "tts",
    label: "Text-to-Speech",
    method: "POST",
    path: "/v1/audio/speech",
    request_template: {
      model: "gpt-4o-mini-tts",
      input: "API key speech synthesis check complete.",
      voice: "alloy",
      response_format: "mp3",
    },
    success_rule: { status: [200], binaryMinBytes: 100 },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://developers.openai.com/api/reference/resources/audio/subresources/speech/methods/create",
    confirmation_note: null,
  },
  {
    provider_slug: "openai",
    key: "embeddings",
    label: "Text Embeddings",
    method: "POST",
    path: "/v1/embeddings",
    request_template: {
      model: "text-embedding-3-small",
      input: "{{prompt}}",
    },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://developers.openai.com/api/reference/resources/embeddings/methods/create",
    confirmation_note: null,
  },
  {
    provider_slug: "openai",
    key: "image_generation",
    label: "Image Generation",
    method: "POST",
    path: "/v1/images/generations",
    request_template: {
      model: "gpt-image-2.5-flare",
      prompt: "A minimal geometric teal cube on a white background",
      n: 1,
      size: "1024x1024",
    },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://developers.openai.com/api/reference/resources/images/methods/generate",
    confirmation_note: null,
  },
  {
    provider_slug: "openai",
    key: "video_generation",
    label: "Video Generation (Needs Confirmation)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: true,
    asset_type: null,
    async_job: true,
    poll_path: null,
    source_url: null,
    confirmation_note:
      "Needs confirmation: No Sora or video generation REST endpoint was listed in developers.openai.com/api/reference/llms.txt as of 2026-12-09. Left null rather than guessing.",
  },

  // --- Sarvam ---
  {
    provider_slug: "sarvam",
    key: "list_models",
    label: "List Models V2",
    method: "GET",
    path: "/v2/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.sarvam.ai/api-reference/chat/models-v2",
    confirmation_note: null,
    model_selection: { items_path: "data", id_field: "id" },
  },
  {
    provider_slug: "sarvam",
    key: "text",
    label: "Chat Completions V2",
    method: "POST",
    path: "/v2/chat/completions",
    request_template: {
      model: "{{model}}",
      messages: [{ role: "user", content: "{{prompt}}" }],
      max_tokens: 150,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "choices[0].message.content",
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.sarvam.ai/api-reference/chat/chat-completions-v2",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1/chat/completions",
        request_template: {
          model: "sarvam-105b",
          messages: [{ role: "user", content: "{{prompt}}" }],
          max_tokens: 150,
        },
        success_rule: {
          status: [200],
          jsonPathExists: "choices[0].message.content",
        },
        source_url:
          "https://docs.sarvam.ai/api-reference/chat/chat-completions-v1",
      },
    ],
    model_selection: {
      default_model: "sarvam-105b",
      preferred_models: [
        "sarvam-105b",
        "sarvam-105b-conversations",
        "glm5.3-flash",
        "gemma4",
        "deepseekv4.1-flash-1017",
      ],
      exclude_access: ["provisioned"],
      exclude_substrings: ["embedding", "clef", "prism"],
    },
  },
  {
    provider_slug: "sarvam",
    key: "reasoning",
    label: "Reasoning (Chat V2)",
    method: "POST",
    path: "/v2/chat/completions",
    request_template: {
      model: "{{model}}",
      reasoning_effort: "low",
      messages: [{ role: "user", content: "{{prompt}}" }],
      max_tokens: 250,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "choices[0].message.content",
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.sarvam.ai/api-reference/chat/chat-completions-v2",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1/chat/completions",
        request_template: {
          model: "sarvam-105b",
          reasoning_effort: "low",
          messages: [{ role: "user", content: "{{prompt}}" }],
          max_tokens: 250,
        },
        success_rule: {
          status: [200],
          jsonPathExists: "choices[0].message.content",
        },
        source_url:
          "https://docs.sarvam.ai/api-reference/chat/chat-completions-v1",
      },
    ],
    model_selection: {
      default_model: "glm5.3-flash",
      preferred_models: [
        "glm5.3-flash",
        "gemma4",
        "deepseekv4.1-flash-1017",
        "glm5.3",
        "sarvam-105b",
      ],
      exclude_access: ["provisioned"],
      exclude_substrings: ["embedding", "clef", "prism", "conversations"],
    },
  },
  {
    provider_slug: "sarvam",
    key: "vision",
    label: "Vision (Chat V2 Multimodal)",
    method: "POST",
    path: "/v2/chat/completions",
    request_template: {
      model: "{{model}}",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this image in one sentence." },
            { type: "image_url", image_url: { url: "{{asset_data_url}}" } },
          ],
        },
      ],
      max_tokens: 120,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "choices[0].message.content",
    },
    cost_warning: false,
    asset_type: "image",
    async_job: false,
    poll_path: null,
    source_url: "https://docs.sarvam.ai/api-reference/chat/chat-completions-v2",
    confirmation_note: null,
    model_selection: {
      default_model: "glm5.3-flash",
      preferred_models: ["glm5.3-flash", "gemma4", "qwen38-27b", "glm5.3"],
      include_prefixes: ["glm5.3", "gemma4", "qwen38"],
      exclude_access: ["provisioned"],
      exclude_substrings: [
        "embedding",
        "clef",
        "prism",
        "conversations",
        "deepseek",
        "sarvam-105b",
      ],
    },
  },
  {
    provider_slug: "sarvam",
    key: "stt",
    label: "Speech-to-Text (Saaras v4)",
    method: "POST",
    path: "/speech-to-text",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: { model: "{{model}}", mode: "transcribe" },
    },
    success_rule: { status: [200], jsonPathExists: "transcript" },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.sarvam.ai/api-reference/speech-to-text/transcribe",
    confirmation_note: null,
    model_selection: {
      default_model: "saaras:v4",
      preferred_models: ["saaras:v4"],
      include_prefixes: ["saaras:"],
    },
  },
  {
    provider_slug: "sarvam",
    key: "tts",
    label: "Text-to-Speech (Bulbul v3)",
    method: "POST",
    path: "/text-to-speech",
    request_template: {
      text: "Hello, Sarvam API key synthesis test.",
      language_code: "en-IN",
      model: "bulbul:v3",
      speaker: "shubh",
    },
    success_rule: { status: [200], jsonHasNonEmptyArray: "audios" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.sarvam.ai/api-reference/text-to-speech/convert",
    confirmation_note: null,
  },
  {
    provider_slug: "sarvam",
    key: "translation",
    label: "Text Translation",
    method: "POST",
    path: "/translate",
    request_template: {
      input: "Hello, how are you today?",
      source_language_code: "en-IN",
      target_language_code: "hi-IN",
    },
    success_rule: { status: [200], jsonPathExists: "translated_text" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.sarvam.ai/api-reference/text/translate-text",
    confirmation_note: null,
  },
  {
    provider_slug: "sarvam",
    key: "embeddings",
    label: "Text Embeddings (EmbeddingGemma 2)",
    method: "POST",
    path: "/v2/embeddings",
    request_template: {
      model: "embeddinggemma-2",
      input: ["task: search result | query: {{prompt}}"],
    },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.sarvam.ai/api/token-factory/models/embeddinggemma-2",
    confirmation_note: null,
  },
  {
    provider_slug: "sarvam",
    key: "document_parse",
    label: "Document AI Parse (Async Job)",
    method: "POST",
    path: "/doc-ai/v1/job/parse",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: { output_format: "md" },
    },
    success_rule: { status: [200, 202], jsonPathExists: "job_id" },
    cost_warning: false,
    asset_type: "image",
    async_job: true,
    poll_path: "/doc-ai/v1/job/{job_id}/status",
    source_url: "https://docs.sarvam.ai/api-reference/doc-ai/job/parse",
    confirmation_note:
      "Needs confirmation: verify whether /doc-ai/v1/job/parse accepts a PNG image file directly or expects a PDF/ZIP upload.",
  },

  // --- NVIDIA NIM ---
  {
    provider_slug: "nvidia-nim",
    key: "list_models",
    label: "List Models (Needs Confirmation)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: null,
    confirmation_note:
      "Needs confirmation: docs.api.nvidia.com/nim/reference/models-1 is a category overview page without a formal GET /v1/models OpenAPI endpoint spec (though /v1/models is widely used on integrate.api.nvidia.com). Left null rather than guessing.",
  },
  {
    provider_slug: "nvidia-nim",
    key: "text",
    label: "Text Generation (Chat Completions)",
    method: "POST",
    path: "/v1/chat/completions",
    request_template: {
      model: "{{model}}",
      messages: [{ role: "user", content: "{{prompt}}" }],
      max_tokens: 1024,
      stream: false,
    },
    success_rule: {
      status: [200],
      jsonPathExistsAny: [
        "choices[0].message.content",
        "choices[0].message.reasoning_content",
      ],
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-5-lightning-30b-a3b-infer",
    confirmation_note: null,
    model_selection: {
      default_model: "nvidia/nemotron-3.5-lightning-30b-a3b",
      preferred_models: ["nvidia/nemotron-3.5-lightning-30b-a3b"],
    },
  },
  {
    provider_slug: "nvidia-nim",
    key: "reasoning",
    label: "Reasoning (Chat Completions)",
    method: "POST",
    path: "/v1/chat/completions",
    request_template: {
      model: "{{model}}",
      reasoning_effort: "low",
      messages: [{ role: "user", content: "{{prompt}}" }],
      max_tokens: 2048,
      stream: false,
    },
    success_rule: {
      status: [200],
      jsonPathExistsAny: [
        "choices[0].message.content",
        "choices[0].message.reasoning_content",
      ],
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3_5-super-vl-120b-a12b-infer",
    confirmation_note: null,
    model_selection: {
      default_model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      preferred_models: ["nvidia/nemotron-3.5-super-vl-120b-a12b"],
    },
  },
  {
    provider_slug: "nvidia-nim",
    key: "vision",
    label: "Vision (Multimodal VLM)",
    method: "POST",
    path: "/v1/chat/completions",
    request_template: {
      model: "{{model}}",
      reasoning_effort: "none",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this image in one sentence." },
            { type: "image_url", image_url: { url: "{{asset_data_url}}" } },
          ],
        },
      ],
      max_tokens: 120,
      stream: false,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "choices[0].message.content",
    },
    cost_warning: false,
    asset_type: "image",
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3_5-super-vl-120b-a12b-infer",
    confirmation_note: null,
    model_selection: {
      default_model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      preferred_models: ["nvidia/nemotron-3.5-super-vl-120b-a12b"],
    },
  },
  {
    provider_slug: "nvidia-nim",
    key: "embeddings",
    label: "Text Embeddings",
    method: "POST",
    path: "/v1/embeddings",
    request_template: {
      model: "nvidia/llama-3.2-nv-embedqa-1b-v2",
      input: ["{{prompt}}"],
      input_type: "query",
      encoding_format: "float",
      truncate: "NONE",
    },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data[0].embedding" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/nvidia-llama-3_2-nv-embedqa-1b-v2-infer",
    confirmation_note: null,
  },
  {
    provider_slug: "nvidia-nim",
    key: "image_generation",
    label: "Image Generation (FLUX.1-schnell, Needs Confirmation)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/black-forest-labs-flux_1-schnell-infer",
    confirmation_note:
      "Needs confirmation: FLUX.1-schnell is hosted on https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell rather than base_url https://integrate.api.nvidia.com. Left path null until cross-subdomain allowlist handling is configured.",
  },
  {
    provider_slug: "nvidia-nim",
    key: "video_generation",
    label: "Video Generation (Stable Video Diffusion, Needs Confirmation)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: true,
    asset_type: null,
    async_job: true,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/stabilityai-stable-video-diffusion-infer",
    confirmation_note:
      "Needs confirmation: Hosted on https://ai.api.nvidia.com/v1/genai/stabilityai/stable-video-diffusion (alternate host) and requires an input image + polling semantics confirmation. Left path null.",
  },
  // --- Groq ---
  ...openAiCompatibleCapabilities({
    provider_slug: "groq",
    listPath: "/openai/v1/models",
    chatPath: "/openai/v1/chat/completions",
    defaultModel: "openai/gpt-oss-120b",
    sourceUrl: "https://console.groq.com/docs/overview",
  }),
  {
    provider_slug: "groq",
    key: "stt",
    label: "Speech-to-Text (Whisper)",
    method: "POST",
    path: "/openai/v1/audio/transcriptions",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: {
        model: "whisper-large-v3-turbo",
      },
    },
    success_rule: { status: [200], jsonPathExists: "text" },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url: "https://console.groq.com/docs/speech-to-text",
    confirmation_note: null,
  },
  // --- Cohere ---
  {
    provider_slug: "cohere",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "models" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.cohere.com/reference/list-models",
    confirmation_note: null,
  },
  {
    provider_slug: "cohere",
    key: "text",
    label: "Text Generation (Chat v2)",
    method: "POST",
    path: "/v2/chat",
    request_template: {
      model: "{{model}}",
      messages: [{ role: "user", content: "{{prompt}}" }],
      max_tokens: 150,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "message.content[0].text",
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.cohere.com/reference/chat",
    confirmation_note: null,
    model_selection: {
      source: "list_models",
      fallbackModel: "command-a-03-2025",
      modelArrayPath: "models",
      idField: "name",
      includeSubstrings: ["command"],
    },
  },
  {
    provider_slug: "cohere",
    key: "embeddings",
    label: "Embeddings (Embed v2)",
    method: "POST",
    path: "/v2/embed",
    request_template: {
      model: "embed-english-v3.0",
      texts: ["{{prompt}}"],
      input_type: "search_query",
      embedding_types: ["float"],
    },
    success_rule: {
      status: [200],
      jsonHasNonEmptyArray: "embeddings.float[0]",
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.cohere.com/reference/embed",
    confirmation_note: null,
  },
  {
    provider_slug: "cohere",
    key: "stt",
    label: "Speech-to-Text (Transcribe)",
    method: "POST",
    path: "/v2/audio/transcriptions",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: {
        model: "cohere-transcribe-03-2026",
        language: "en",
      },
    },
    success_rule: { status: [200], jsonPathExists: "text" },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url: "https://docs.cohere.com/reference/transcribe",
    confirmation_note: null,
  },
  // --- Cerebras ---
  ...openAiCompatibleCapabilities({
    provider_slug: "cerebras",
    listPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    defaultModel: "gpt-oss-120b",
    sourceUrl: "https://inference-docs.cerebras.ai/introduction",
  }),
  // --- SambaNova ---
  ...openAiCompatibleCapabilities({
    provider_slug: "sambanova",
    listPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    defaultModel: "Meta-Llama-3.1-8B-Instruct",
    sourceUrl: "https://docs.sambanova.ai/",
  }),
  // --- Fireworks AI ---
  ...openAiCompatibleCapabilities({
    provider_slug: "fireworks",
    listPath: "/inference/v1/models",
    chatPath: "/inference/v1/chat/completions",
    defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct",
    sourceUrl: "https://docs.fireworks.ai/api-reference/introduction",
    embeddingsPath: "/inference/v1/embeddings",
    embeddingsModel: "nomic-ai/nomic-embed-text-v1.5",
  }),
  // --- Cloudflare Workers AI ---
  {
    provider_slug: "cloudflare-workers-ai",
    key: "text",
    label: "Text Generation (Workers AI)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://developers.cloudflare.com/workers-ai/",
    confirmation_note:
      "Needs confirmation: Cloudflare REST endpoints require your account_id in the URL path (/client/v4/accounts/{account_id}/ai/v1/chat/completions). Use Custom API mode with your account_id.",
  },
  // --- ElevenLabs ---
  {
    provider_slug: "elevenlabs",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1/models",
    request_template: null,
    success_rule: { status: [200] },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://elevenlabs.io/docs/api-reference/models/list",
    confirmation_note: null,
  },
  {
    provider_slug: "elevenlabs",
    key: "stt",
    label: "Speech-to-Text (Scribe)",
    method: "POST",
    path: "/v1/speech-to-text",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: {
        model_id: "scribe_v2",
      },
    },
    success_rule: { status: [200], jsonPathExists: "text" },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url: "https://elevenlabs.io/docs/api-reference/speech-to-text",
    confirmation_note: null,
  },
  {
    provider_slug: "elevenlabs",
    key: "tts",
    label: "Text-to-Speech",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://elevenlabs.io/docs/api-reference/text-to-speech",
    confirmation_note:
      "Needs confirmation: /v1/text-to-speech/{voice_id} requires choosing a voice_id in the path.",
  },
  // --- AssemblyAI ---
  {
    provider_slug: "assemblyai",
    key: "stt",
    label: "Speech-to-Text (Async Upload + Transcript)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: "audio",
    async_job: true,
    poll_path: null,
    source_url: "https://www.assemblyai.com/docs",
    confirmation_note:
      "Needs confirmation: AssemblyAI STT uses a two-step upload (POST /v2/upload -> POST /v2/transcript with audio_url -> poll GET /v2/transcript/{id}).",
  },
  // --- Deepgram ---
  {
    provider_slug: "deepgram",
    key: "stt",
    label: "Speech-to-Text (Pre-recorded)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url: "https://developers.deepgram.com/reference/listen-file",
    confirmation_note:
      "Needs confirmation: Deepgram uses 'Authorization: Token <key>' prefix and raw binary audio body on POST /v1/listen.",
  },
  // --- Stability AI ---
  {
    provider_slug: "stability-ai",
    key: "image_generation",
    label: "Image Generation (v2beta)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://platform.stability.ai/docs/api-reference",
    confirmation_note:
      "Needs confirmation: v2beta image generation uses multipart/form-data without a file upload (prompt-only form fields).",
  },
  // --- Voyage AI ---
  {
    provider_slug: "voyage-ai",
    key: "embeddings",
    label: "Embeddings",
    method: "POST",
    path: "/v1/embeddings",
    request_template: {
      model: "voyage-4-lite",
      input: ["{{prompt}}"],
    },
    success_rule: {
      status: [200],
      jsonHasNonEmptyArray: "data[0].embedding",
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.voyageai.com/reference/embeddings-api",
    confirmation_note: null,
  },
  // --- Jina AI ---
  {
    provider_slug: "jina-ai",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://jina.ai/embeddings/",
    confirmation_note: null,
  },
  {
    provider_slug: "jina-ai",
    key: "embeddings",
    label: "Embeddings",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://jina.ai/embeddings/",
    confirmation_note:
      "Needs confirmation: verify exact current Jina embedding model ID from GET /v1/models before enabling.",
  },
  // --- AI21 Labs ---
  {
    provider_slug: "ai21-labs",
    key: "text",
    label: "Text Generation (Jamba)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.ai21.com/",
    confirmation_note:
      "Needs confirmation: POST /studio/v1/chat/completions requires confirming exact current Jamba model identifier.",
  },
  // --- OpenRouter ---
  ...openAiCompatibleCapabilities({
    provider_slug: "openrouter",
    listPath: "/api/v1/models",
    chatPath: "/api/v1/chat/completions",
    defaultModel: "openrouter/free",
    sourceUrl: "https://openrouter.ai/docs/quickstart",
    embeddingsPath: "/api/v1/embeddings",
    embeddingsModel: "openai/text-embedding-3-small",
  }),
  // --- Mistral AI ---
  ...openAiCompatibleCapabilities({
    provider_slug: "mistral",
    listPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    defaultModel: "mistral-small-latest",
    sourceUrl: "https://docs.mistral.ai/api/",
    embeddingsPath: "/v1/embeddings",
    embeddingsModel: "mistral-embed",
  }),
  // --- DeepSeek ---
  ...openAiCompatibleCapabilities({
    provider_slug: "deepseek",
    listPath: "/models",
    chatPath: "/chat/completions",
    defaultModel: "deepseek-chat",
    sourceUrl: "https://api-docs.deepseek.com/",
  }),
  // --- xAI ---
  ...openAiCompatibleCapabilities({
    provider_slug: "xai",
    listPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    defaultModel: "grok-4.7",
    sourceUrl: "https://docs.x.ai/docs/overview",
  }),
  // --- Replicate ---
  {
    provider_slug: "replicate",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "results" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://replicate.com/docs/reference/http",
    confirmation_note: null,
  },
  // --- Hugging Face Inference ---
  ...openAiCompatibleCapabilities({
    provider_slug: "huggingface",
    listPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    defaultModel: "meta-llama/Llama-3.1-8B-Instruct",
    sourceUrl: "https://huggingface.co/docs/inference-providers/index",
  }),
  // --- Together AI ---
  ...openAiCompatibleCapabilities({
    provider_slug: "together",
    listPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    defaultModel: "Qwen/Qwen3.5-9B",
    sourceUrl: "https://docs.together.ai/reference/completions",
    embeddingsPath: "/v1/embeddings",
    embeddingsModel: "togethercomputer/m2-bert-80M-32k-retrieval",
  }),
  // --- Anthropic ---
  {
    provider_slug: "anthropic",
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://platform.claude.com/docs/en/api/models-list",
    confirmation_note: null,
  },
  {
    provider_slug: "anthropic",
    key: "text",
    label: "Text Generation (Messages)",
    method: "POST",
    path: "/v1/messages",
    request_template: {
      _headers: {
        "anthropic-version": "2023-06-01",
      },
      model: "{{model}}",
      max_tokens: 150,
      messages: [{ role: "user", content: "{{prompt}}" }],
    },
    success_rule: { status: [200], jsonPathExists: "content[0].text" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://platform.claude.com/docs/en/api/messages",
    confirmation_note: null,
    model_selection: {
      source: "list_models",
      fallbackModel: "claude-sonnet-4-5",
      modelArrayPath: "data",
      idField: "id",
      includeSubstrings: ["claude"],
    },
  },
  // --- Perplexity ---
  ...openAiCompatibleCapabilities({
    provider_slug: "perplexity",
    listPath: "/orchestrator/v1/models",
    chatPath: "/orchestrator/v1/chat/completions",
    defaultModel: "perplexity/auto",
    sourceUrl: "https://docs.perplexity.ai/getting-started/overview",
    embeddingsPath: "/v1/embeddings",
    embeddingsModel: "pplx-embed-v2-context-0.6b",
  }),
  // --- GitHub Models (Retired) ---
  {
    provider_slug: "github-models",
    key: "list_models",
    label: "List Models (Retired)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.github.com/en/github-models",
    confirmation_note:
      "GitHub Models API and playground were permanently retired on July 30, 2026.",
  },
  // --- GitHub Copilot (Consumer/Student Subscription) ---
  {
    provider_slug: "github-copilot",
    key: "text",
    label: "IDE & Web Subscription (No API Key)",
    method: null,
    path: null,
    request_template: null,
    success_rule: null,
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://docs.github.com/en/copilot",
    confirmation_note:
      "Consumer/student subscription only. Does not grant a standalone REST API key.",
  },
];

export const TEST_ASSETS_SEED: TestAssetSeed[] = [
  {
    type: "image",
    storage_path: "samples/sample-image.png",
    local_file: "supabase/seed-assets/sample-image.png",
    duration_sec: null,
    mime: "image/png",
    description:
      "512x384 synthetic color-bar test pattern with timestamp overlay and checkerboard pattern for Vision API verification.",
    expected_text:
      "Synthetic SMPTE-style vertical color bars (red, green, yellow, blue, magenta, cyan) with a diagonal rainbow gradient stripe, a dark 00:00:00.000 timestamp box in the top-left corner, and a small checkerboard grid near the lower right.",
  },
  {
    type: "audio",
    storage_path: "samples/sample-audio-10s.wav",
    local_file: "supabase/seed-assets/sample-audio-10s.wav",
    duration_sec: 10.0,
    mime: "audio/wav",
    description:
      "10-second 16kHz mono PCM WAV spoken English sample for Speech-to-Text verification.",
    expected_text:
      "Hello. This is a ten second audio test sample for speech to text verification. Today we are testing audio transcription.",
  },
  {
    type: "video",
    storage_path: "samples/sample-video-2s.mp4",
    local_file: "supabase/seed-assets/sample-video-2s.mp4",
    duration_sec: 2.0,
    mime: "video/mp4",
    description:
      "2-second 320x240 H.264 MP4 clip with 440Hz AAC audio track for multimodal video verification.",
    expected_text: null,
  },
];

export const SAMPLE_PROMPTS_SEED: SamplePromptSeed[] = [
  // factual (3)
  {
    category: "factual",
    prompt:
      "What is the boiling point of water at standard atmospheric pressure in Celsius and Fahrenheit?",
  },
  {
    category: "factual",
    prompt: "Name the three branches of the Indian Parliament and state one role of each.",
  },
  {
    category: "factual",
    prompt:
      "Which HTTP status code indicates rate limiting, and which response header commonly tells clients when to retry?",
  },
  // reasoning (3)
  {
    category: "reasoning",
    prompt:
      "A train leaves Station A at 09:00 traveling at 60 km/h. Another leaves Station B (300 km away) toward A at 10:00 at 90 km/h. At what time do they meet?",
  },
  {
    category: "reasoning",
    prompt:
      "Three boxes are labeled 'Apples', 'Oranges', and 'Mixed'. Every label is wrong. You may pick one fruit from one box. Which box do you pick from to relabel all three correctly?",
  },
  {
    category: "reasoning",
    prompt:
      "If all glimmers are sparks, and no sparks are shadows, does it follow that no glimmers are shadows? Explain briefly.",
  },
  // decision-making (3)
  {
    category: "decision-making",
    prompt:
      "A small API service receives 50 requests per second with 95% reads and 5% writes. Compare using an in-memory cache versus read replicas and recommend one for a 2-engineer team.",
  },
  {
    category: "decision-making",
    prompt:
      "Should an authentication token check happen via database lookup or stateless JWT verification when instant revocation is mandatory? State your recommendation and trade-offs.",
  },
  {
    category: "decision-making",
    prompt:
      "A public form gets occasional bot bursts. Compare rate limiting by IP with adding CAPTCHA, and suggest a phased rollout.",
  },
  // coding (3)
  {
    category: "coding",
    prompt:
      "Write a pure TypeScript function `redactApiKey(text: string): string` that masks Bearer tokens and `sk-` / `nvapi-` / `AIza` style keys without altering normal words.",
  },
  {
    category: "coding",
    prompt:
      "Write a SQL query using PostgreSQL `jsonb` operators to find all rows in `capabilities` where `success_rule->>'status'` contains `200`.",
  },
  {
    category: "coding",
    prompt:
      "Explain why `Promise.allSettled` is preferred over `Promise.all` when running independent API capability probes concurrently, and show a 6-line TypeScript example.",
  },
  // summarization (3)
  {
    category: "summarization",
    prompt:
      "Summarize in two sentences: Row Level Security (RLS) in Postgres attaches access predicates directly to table rows so even public API keys can safely read public catalog tables while writes remain blocked unless explicitly permitted.",
  },
  {
    category: "summarization",
    prompt:
      "Summarize in three bullet points: HTTP 429 indicates temporary throttling, 401 means missing or invalid credentials, 403 means authenticated but lacking permission for the resource or billing tier, and 404 on a model path often means the model ID is retired or unavailable.",
  },
  {
    category: "summarization",
    prompt:
      "Condense into one clear takeaway: Consumer chat subscriptions like ChatGPT Plus bill flat monthly fees for the web app and do not include API keys, whereas developer API platforms meter tokens or characters separately.",
  },
];
