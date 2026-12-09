-- Phase 3: Add expected_text to test_assets and configure dynamic model selection
-- plus confirmed Vision & Speech-to-Text payloads from official provider docs.

alter table public.test_assets
  add column if not exists expected_text text;

update public.test_assets
set expected_text = 'Hello. This is a ten second audio test sample for speech to text verification. Today we are testing audio transcription.'
where storage_path = 'samples/sample-audio-10s.wav';

update public.test_assets
set expected_text = 'Synthetic SMPTE-style vertical color bars (red, green, yellow, blue, magenta, cyan) with a diagonal rainbow gradient stripe, a dark 00:00:00.000 timestamp box in the top-left corner, and a small checkerboard grid near the lower right.'
where storage_path = 'samples/sample-image.png';

-- Google Gemini: Vision (inline image input via generateContent + list_models selection)
update public.capabilities
set
  path = '/v1beta/models/{{model}}:generateContent',
  request_template = '{"contents":[{"parts":[{"text":"Describe this image in one sentence."},{"inlineData":{"mimeType":"{{asset_mime}}","data":"{{asset_base64}}"}}]}]}'::jsonb,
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
  and key = 'vision';

-- Google Gemini: STT (inline audio understanding via generateContent + list_models selection)
update public.capabilities
set
  path = '/v1beta/models/{{model}}:generateContent',
  request_template = '{"contents":[{"parts":[{"text":"Transcribe only the exact spoken words in this audio clip with no commentary."},{"inlineData":{"mimeType":"{{asset_mime}}","data":"{{asset_base64}}"}}]}]}'::jsonb,
  confirmation_note = null,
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
  and key = 'stt';

-- OpenAI: Vision (Responses API primary + Chat Completions 404 fallback + list_models selection)
update public.capabilities
set
  path = '/v1/responses',
  request_template = '{"model":"{{model}}","input":[{"role":"user","content":[{"type":"input_text","text":"Describe this image in one sentence."},{"type":"input_image","image_url":"{{asset_data_url}}"}]}],"max_output_tokens":120}'::jsonb,
  fallback_endpoints = '[
    {
      "method": "POST",
      "path": "/v1/chat/completions",
      "request_template": {
        "model": "{{model}}",
        "messages": [
          {
            "role": "user",
            "content": [
              { "type": "text", "text": "Describe this image in one sentence." },
              { "type": "image_url", "image_url": { "url": "{{asset_data_url}}" } }
            ]
          }
        ],
        "max_completion_tokens": 120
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
      "gpt-5.4"
    ],
    "include_prefixes": ["gpt-", "o3", "o4"],
    "exclude_substrings": ["image", "audio", "transcribe", "tts", "realtime", "whisper", "search", "moderation", "embed", "codex"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'vision';

-- OpenAI: STT (multipart /v1/audio/transcriptions + list_models transcription selection)
update public.capabilities
set
  request_template = '{"contentType":"multipart/form-data","fileField":"file","fields":{"model":"{{model}}","response_format":"json"}}'::jsonb,
  model_selection = '{
    "default_model": "gpt-transcribe",
    "preferred_models": [
      "gpt-transcribe",
      "gpt-4o-transcribe",
      "gpt-4o-mini-transcribe",
      "whisper-1"
    ],
    "include_prefixes": ["gpt-transcribe", "gpt-4o-transcribe", "gpt-4o-mini-transcribe", "whisper"],
    "exclude_substrings": ["realtime", "live", "diarize", "tts"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'stt';

-- Sarvam: Vision (/v2/chat/completions multimodal models + list_models selection)
update public.capabilities
set
  request_template = '{"model":"{{model}}","messages":[{"role":"user","content":[{"type":"text","text":"Describe this image in one sentence."},{"type":"image_url","image_url":{"url":"{{asset_data_url}}"}}]}],"max_tokens":120}'::jsonb,
  model_selection = '{
    "default_model": "glm5.3-flash",
    "preferred_models": [
      "glm5.3-flash",
      "gemma4",
      "qwen38-27b",
      "glm5.3"
    ],
    "include_prefixes": ["glm5.3", "gemma4", "qwen38"],
    "exclude_access": ["provisioned"],
    "exclude_substrings": ["embedding", "clef", "prism", "conversations", "deepseek", "sarvam-105b"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'sarvam')
  and key = 'vision';

-- Sarvam: STT (multipart /speech-to-text saaras:v4)
update public.capabilities
set
  request_template = '{"contentType":"multipart/form-data","fileField":"file","fields":{"model":"{{model}}","mode":"transcribe"}}'::jsonb,
  model_selection = '{
    "default_model": "saaras:v4",
    "preferred_models": ["saaras:v4"],
    "include_prefixes": ["saaras:"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'sarvam')
  and key = 'stt';

-- NVIDIA NIM: Vision (explicit model_selection consistent with Nemotron VLM docs)
update public.capabilities
set
  request_template = '{"model":"{{model}}","messages":[{"role":"user","content":[{"type":"text","text":"Describe this image in one sentence."},{"type":"image_url","image_url":{"url":"{{asset_data_url}}"}}]}],"max_tokens":120,"stream":false,"reasoning_effort":"none"}'::jsonb,
  model_selection = '{
    "default_model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "preferred_models": ["nvidia/nemotron-3.5-super-vl-120b-a12b"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'nvidia-nim')
  and key = 'vision';
