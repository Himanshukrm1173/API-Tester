-- Phase 5 Step 0: Use list_models dynamically wherever available and keep seeded
-- model IDs only as fallback defaults.

-- OpenAI Image Generation: select from list_models (gpt-image-*) with seeded fallback
update public.capabilities
set
  request_template = '{"model":"{{model}}","prompt":"A minimal geometric teal cube on a white background","n":1,"size":"1024x1024"}'::jsonb,
  model_selection = '{
    "default_model": "gpt-image-2.6-flare",
    "preferred_models": ["gpt-image-2.6-flare", "gpt-image-2.5-flare", "gpt-image-2.6-sunburst", "gpt-image-2", "gpt-image-1"],
    "include_prefixes": ["gpt-image-"],
    "exclude_substrings": ["mini-deprecated"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'image_generation';

-- OpenAI Embeddings & TTS: select from list_models with seeded fallback
update public.capabilities
set
  request_template = '{"model":"{{model}}","input":"{{prompt}}"}'::jsonb,
  model_selection = '{
    "default_model": "text-embedding-3-small",
    "preferred_models": ["text-embedding-3-small", "text-embedding-3-large"],
    "include_prefixes": ["text-embedding-"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'embeddings';

update public.capabilities
set
  request_template = '{"model":"{{model}}","input":"API key speech synthesis check complete.","voice":"alloy","response_format":"mp3"}'::jsonb,
  model_selection = '{
    "default_model": "gpt-4o-mini-tts",
    "preferred_models": ["gpt-4o-mini-tts", "tts-1"],
    "include_prefixes": ["gpt-4o-mini-tts", "tts-1"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'openai')
  and key = 'tts';

-- Google Gemini Image Generation, TTS, Video Generation: select from list_models with seeded fallback
update public.capabilities
set
  request_template = '{"model":"{{model}}","input":[{"type":"text","text":"A minimal geometric teal cube on a clean white background"}],"response_modalities":["IMAGE"]}'::jsonb,
  model_selection = '{
    "default_model": "gemini-3.1-flash-lite-image",
    "preferred_models": ["gemini-3.1-flash-lite-image", "gemini-2.5-flash-image", "gemini-3-pro-image-preview"],
    "include_prefixes": ["gemini-"],
    "exclude_substrings": ["tts", "embed", "transcribe", "live", "robotics", "omni"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'image_generation';

update public.capabilities
set
  request_template = '{"model":"{{model}}","input":"Hello, API key audio check complete.","response_modalities":["AUDIO"]}'::jsonb,
  model_selection = '{
    "default_model": "gemini-3.8-flash-tts",
    "preferred_models": ["gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts"],
    "include_prefixes": ["gemini-"],
    "exclude_substrings": ["image", "embed", "transcribe", "live", "robotics", "omni"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'tts';

update public.capabilities
set
  request_template = '{"model":"{{model}}","input":"A minimal teal sphere gently bouncing on a white grid.","background":true}'::jsonb,
  model_selection = '{
    "default_model": "gemini-omni-1.2-flash",
    "preferred_models": ["gemini-omni-1.2-flash"],
    "include_prefixes": ["gemini-omni"]
  }'::jsonb
where provider_id = (select id from public.providers where slug = 'google-gemini')
  and key = 'video_generation';
