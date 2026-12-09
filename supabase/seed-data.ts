export interface ProviderSeed {
  slug: string;
  name: string;
  base_url: string;
  auth_type: "bearer" | "api_key_header" | "query_param" | "none";
  auth_header_name: string | null;
  docs_url: string;
  free_offer_type: "api_access" | "consumer_subscription" | "none";
  free_offer_note: string;
  offer_status: "active" | "conditional" | "paid_only" | "expired" | "unknown";
  source_url: string;
  last_verified: string;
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
  },
];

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
      max_tokens: 150,
      stream: false,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "choices[0].message.content",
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
      max_tokens: 250,
      stream: false,
    },
    success_rule: {
      status: [200],
      jsonPathExists: "choices[0].message.content",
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
      model: "nvidia/nv-embedqa-e5-v5",
      input: ["{{prompt}}"],
      input_type: "query",
      encoding_format: "float",
    },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url:
      "https://docs.api.nvidia.com/nim/reference/nvidia-nv-embedqa-e5-v5-infer",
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
