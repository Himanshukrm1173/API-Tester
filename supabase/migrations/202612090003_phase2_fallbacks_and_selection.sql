-- Phase 2: Store newer-vs-legacy fallback endpoints and model selection rules
-- in public.capabilities so zero endpoints or model IDs are hardcoded in app code.

alter table public.capabilities
  add column if not exists fallback_endpoints jsonb,
  add column if not exists model_selection jsonb;

-- Google Gemini: list_models extraction rules
update public.capabilities
set
  model_selection = '{"items_path":"models","id_field":"name","strip_prefix":"models/"}'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'list_models';

-- Google Gemini: text (Interactions primary -> generateContent legacy fallback on 404)
update public.capabilities
set
  path = '/v1beta/interactions',
  request_template = '{"model":"{{model}}","input":"{{prompt}}"}'::jsonb,
  success_rule = '{"status":[200],"jsonPathEquals":{"path":"status","value":"completed"}}'::jsonb,
  source_url = 'https://aistudio.google.com/api-reference/interactions-api/create-interaction',
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1beta/models/{{model}}:generateContent",
      "request_template": {
        "contents": [{ "parts": [{ "text": "{{prompt}}" }] }]
      },
      "success_rule": {
        "status": [200],
        "jsonPathExists": "candidates[0].content.parts[0].text"
      },
      "source_url": "https://aistudio.google.com/api-reference/generate-content/generate-content"
    }
  ]'::jsonb,
  model_selection = '{
    "default_model": "gemini-3.5-flash-lite",
    "preferred_models": [
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-4-hydrogen",
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash"
    ],
    "require_method": "generateContent",
    "exclude_substrings": ["tts", "image", "embed", "transcribe", "omni", "live", "robotics", "computer-use"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'text';

-- Google Gemini: reasoning (Interactions primary -> generateContent legacy fallback on 404)
update public.capabilities
set
  path = '/v1beta/interactions',
  request_template = '{"model":"{{model}}","input":"{{prompt}}","generation_config":{"thinking_summaries":"auto"}}'::jsonb,
  success_rule = '{"status":[200],"jsonPathEquals":{"path":"status","value":"completed"}}'::jsonb,
  source_url = 'https://aistudio.google.com/docs/thinking',
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1beta/models/{{model}}:generateContent",
      "request_template": {
        "contents": [{ "parts": [{ "text": "{{prompt}}" }] }]
      },
      "success_rule": {
        "status": [200],
        "jsonPathExists": "candidates[0].content.parts[0].text"
      },
      "source_url": "https://aistudio.google.com/api-reference/generate-content/generate-content"
    }
  ]'::jsonb,
  model_selection = '{
    "default_model": "gemini-4-hydrogen",
    "preferred_models": [
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite"
    ],
    "require_method": "generateContent",
    "exclude_substrings": ["tts", "image", "embed", "transcribe", "omni", "live", "robotics", "computer-use"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'reasoning';

-- OpenAI: list_models extraction rules
update public.capabilities
set
  model_selection = '{"items_path":"data","id_field":"id"}'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'list_models';

-- OpenAI: text (Responses primary -> Chat Completions legacy fallback on 404)
update public.capabilities
set
  request_template = '{"model":"{{model}}","input":"{{prompt}}","max_output_tokens":150}'::jsonb,
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1/chat/completions",
      "request_template": {
        "model": "{{model}}",
        "messages": [{ "role": "user", "content": "{{prompt}}" }],
        "max_completion_tokens": 150
      },
      "success_rule": {
        "status": [200],
        "jsonPathExists": "choices[0].message.content"
      },
      "source_url": "https://developers.openai.com/api/reference/resources/chat"
    }
  ]'::jsonb,
  model_selection = '{
    "default_model": "gpt-6-luna",
    "preferred_models": [
      "gpt-6-luna",
      "gpt-5.6-luna",
      "gpt-5.4-mini",
      "gpt-4.1-mini",
      "gpt-4o-mini",
      "gpt-4.1-nano",
      "gpt-6.2-sol",
      "gpt-5.4"
    ],
    "include_prefixes": ["gpt-", "o3", "o4"],
    "exclude_substrings": ["image", "audio", "transcribe", "tts", "realtime", "whisper", "search", "moderation", "embed", "codex"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'text';

-- OpenAI: reasoning (Responses primary -> Chat Completions legacy fallback on 404)
update public.capabilities
set
  request_template = '{"model":"{{model}}","reasoning":{"effort":"low"},"input":"{{prompt}}","max_output_tokens":250}'::jsonb,
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1/chat/completions",
      "request_template": {
        "model": "{{model}}",
        "messages": [{ "role": "user", "content": "{{prompt}}" }],
        "max_completion_tokens": 250
      },
      "success_rule": {
        "status": [200],
        "jsonPathExists": "choices[0].message.content"
      },
      "source_url": "https://developers.openai.com/api/reference/resources/chat"
    }
  ]'::jsonb,
  model_selection = '{
    "default_model": "gpt-6.1-terra",
    "preferred_models": [
      "gpt-6.1-terra",
      "gpt-6.2-astra",
      "gpt-6-astra",
      "gpt-5.4",
      "o4-mini",
      "o3-mini",
      "gpt-6-luna"
    ],
    "include_prefixes": ["gpt-", "o1", "o3", "o4"],
    "exclude_substrings": ["image", "audio", "transcribe", "tts", "realtime", "whisper", "search", "moderation", "embed"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'reasoning';

-- Sarvam: list_models extraction rules
update public.capabilities
set
  model_selection = '{"items_path":"data","id_field":"id"}'::jsonb
where provider_id = (select id from public.providers where slug = 'sarvam')
  and key = 'list_models';

-- Sarvam: text (V2 Chat Completions primary -> V1 legacy fallback on 404)
update public.capabilities
set
  request_template = '{"model":"{{model}}","messages":[{"role":"user","content":"{{prompt}}"}],"max_tokens":150}'::jsonb,
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1/chat/completions",
      "request_template": {
        "model": "sarvam-105b",
        "messages": [{ "role": "user", "content": "{{prompt}}" }],
        "max_tokens": 150
      },
      "success_rule": {
        "status": [200],
        "jsonPathExists": "choices[0].message.content"
      },
      "source_url": "https://docs.sarvam.ai/api-reference/chat/chat-completions-v1"
    }
  ]'::jsonb,
  model_selection = '{
    "default_model": "sarvam-105b",
    "preferred_models": [
      "sarvam-105b",
      "sarvam-105b-conversations",
      "glm5.3-flash",
      "gemma4",
      "deepseekv4.1-flash-1017"
    ],
    "exclude_access": ["provisioned"],
    "exclude_substrings": ["embedding", "clef", "prism"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'sarvam')
  and key = 'text';

-- Sarvam: reasoning (V2 Chat Completions primary -> V1 legacy fallback on 404)
update public.capabilities
set
  request_template = '{"model":"{{model}}","reasoning_effort":"low","messages":[{"role":"user","content":"{{prompt}}"}],"max_tokens":250}'::jsonb,
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1/chat/completions",
      "request_template": {
        "model": "sarvam-105b",
        "reasoning_effort": "low",
        "messages": [{ "role": "user", "content": "{{prompt}}" }],
        "max_tokens": 250
      },
      "success_rule": {
        "status": [200],
        "jsonPathExists": "choices[0].message.content"
      },
      "source_url": "https://docs.sarvam.ai/api-reference/chat/chat-completions-v1"
    }
  ]'::jsonb,
  model_selection = '{
    "default_model": "glm5.3-flash",
    "preferred_models": [
      "glm5.3-flash",
      "gemma4",
      "deepseekv4.1-flash-1017",
      "glm5.3",
      "sarvam-105b"
    ],
    "exclude_access": ["provisioned"],
    "exclude_substrings": ["embedding", "clef", "prism", "conversations"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'sarvam')
  and key = 'reasoning';

-- NVIDIA NIM: text and reasoning model selection metadata
update public.capabilities
set
  request_template = '{"model":"{{model}}","messages":[{"role":"user","content":"{{prompt}}"}],"max_tokens":150,"stream":false}'::jsonb,
  model_selection = '{
    "default_model": "nvidia/nemotron-3.5-lightning-30b-a3b",
    "preferred_models": ["nvidia/nemotron-3.5-lightning-30b-a3b"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'nvidia-nim')
  and key = 'text';

update public.capabilities
set
  request_template = '{"model":"{{model}}","reasoning_effort":"low","messages":[{"role":"user","content":"{{prompt}}"}],"max_tokens":250,"stream":false}'::jsonb,
  model_selection = '{
    "default_model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "preferred_models": ["nvidia/nemotron-3.5-super-vl-120b-a12b"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'nvidia-nim')
  and key = 'reasoning';
