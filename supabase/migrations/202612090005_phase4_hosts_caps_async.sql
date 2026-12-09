-- Phase 4: Per-provider allowed_hosts, capability host/media-cap/async fields,
-- and confirmed costly/async endpoints (cheapest models & smallest outputs).

alter table public.providers
  add column if not exists allowed_hosts text[] not null default '{}';

update public.providers
set allowed_hosts = array['generativelanguage.googleapis.com']
where slug = 'google-gemini';

update public.providers
set allowed_hosts = array['api.openai.com']
where slug = 'openai';

update public.providers
set allowed_hosts = array['api.sarvam.ai']
where slug = 'sarvam';

update public.providers
set allowed_hosts = array['integrate.api.nvidia.com', 'ai.api.nvidia.com']
where slug = 'nvidia-nim';

alter table public.capabilities
  add column if not exists host text,
  add column if not exists max_response_bytes integer not null default 1048576,
  add column if not exists max_wait_ms integer,
  add column if not exists job_id_pattern text;

-- Raise response cap to 8 MB for generated media capabilities; keep 1 MB default otherwise
update public.capabilities
set max_response_bytes = 8388608
where key in ('image_generation', 'tts', 'video_generation');

-- Mark all TTS capabilities with cost_warning = true so costly safeguards apply uniformly
update public.capabilities
set cost_warning = true
where key = 'tts';

-- OpenAI: Image Generation (current fast/cheapest flare model, n=1, lowest 1024x1024)
update public.capabilities
set
  request_template = '{"model":"gpt-image-2.6-flare","prompt":"A minimal geometric teal cube on a white background","n":1,"size":"1024x1024"}'::jsonb,
  cost_warning = true,
  max_response_bytes = 8388608
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'image_generation';

-- Google Gemini: Image Generation (request image modality explicitly, 1 minimal prompt)
update public.capabilities
set
  request_template = '{"model":"gemini-3.1-flash-lite-image","input":[{"type":"text","text":"A minimal geometric teal cube on a clean white background"}],"response_modalities":["IMAGE"]}'::jsonb,
  cost_warning = true,
  max_response_bytes = 8388608
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'image_generation';

-- Google Gemini: TTS (request AUDIO modality explicitly via Interactions API)
update public.capabilities
set
  request_template = '{"model":"gemini-3.8-flash-tts","input":"Hello, API key audio check complete.","response_modalities":["AUDIO"]}'::jsonb,
  cost_warning = true,
  max_response_bytes = 8388608
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'tts';

-- Google Gemini: Video Generation (background=true async job + GET /v1beta/interactions/{id})
update public.capabilities
set
  async_job = true,
  poll_path = '/v1beta/interactions/{id}',
  max_wait_ms = 120000,
  job_id_pattern = '^[A-Za-z0-9_-]{4,128}$',
  max_response_bytes = 8388608,
  cost_warning = true,
  confirmation_note = null,
  request_template = '{"model":"gemini-omni-1.2-flash","input":"A minimal teal sphere gently bouncing on a white grid.","background":true}'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'video_generation';

-- Google Gemini: Video Understanding (2s sample MP4 clip via generateContent inlineData)
insert into public.capabilities (
  provider_id,
  key,
  label,
  method,
  path,
  request_template,
  success_rule,
  cost_warning,
  asset_type,
  async_job,
  poll_path,
  source_url,
  confirmation_note,
  max_response_bytes,
  model_selection
)
values (
  (select id from public.providers where slug = 'google-gemini'),
  'video_understanding',
  'Video Understanding (2s Sample Clip)',
  'POST',
  '/v1beta/models/{{model}}:generateContent',
  '{"contents":[{"parts":[{"text":"Describe what happens in this short video clip in one sentence."},{"inlineData":{"mimeType":"{{asset_mime}}","data":"{{asset_base64}}"}}]}]}'::jsonb,
  '{"status":[200],"jsonPathExists":"candidates[0].content.parts[0].text"}'::jsonb,
  false,
  'video',
  false,
  null,
  'https://aistudio.google.com/docs/video-understanding',
  null,
  1048576,
  '{
    "default_model": "gemini-3.5-flash-lite",
    "preferred_models": ["gemini-3.5-flash-lite","gemini-3.8-flash","gemini-3.6-flash","gemini-4-hydrogen","gemini-2.5-flash-lite","gemini-2.0-flash"],
    "require_method": "generateContent",
    "exclude_substrings": ["tts","image","embed","transcribe","omni","live","robotics","computer-use"]
  }'::jsonb
)
on conflict (provider_id, key) do update
set
  label = excluded.label,
  method = excluded.method,
  path = excluded.path,
  request_template = excluded.request_template,
  success_rule = excluded.success_rule,
  asset_type = excluded.asset_type,
  source_url = excluded.source_url,
  model_selection = excluded.model_selection;

-- NVIDIA NIM: Image Generation (FLUX.1-schnell on ai.api.nvidia.com, steps=1 minimal run)
update public.capabilities
set
  label = 'Image Generation (FLUX.1-schnell)',
  host = 'ai.api.nvidia.com',
  method = 'POST',
  path = '/v1/genai/black-forest-labs/flux.1-schnell',
  request_template = '{"prompt":"A minimal geometric teal cube on a white background","width":1024,"height":1024,"steps":1,"seed":0}'::jsonb,
  success_rule = '{"status":[200],"jsonHasNonEmptyArray":"artifacts"}'::jsonb,
  cost_warning = true,
  max_response_bytes = 8388608,
  confirmation_note = null
where provider_id = (select id from public.providers where slug = 'nvidia-nim')
  and key = 'image_generation';
