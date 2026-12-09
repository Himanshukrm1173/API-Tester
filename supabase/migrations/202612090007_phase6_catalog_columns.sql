-- Phase 6: Provider catalog search & filtering columns (`aliases`, `category`),
-- `closed` offer_status support, and GIN indexes. RLS remains public SELECT only.

alter table public.providers
  add column if not exists aliases text[] not null default '{}',
  add column if not exists category text[] not null default '{}';

alter table public.providers
  drop constraint if exists providers_offer_status_check;

alter table public.providers
  add constraint providers_offer_status_check
  check (offer_status in ('active', 'conditional', 'paid_only', 'expired', 'closed', 'unknown'));

create index if not exists providers_aliases_gin_idx
  on public.providers using gin (aliases);

create index if not exists providers_category_gin_idx
  on public.providers using gin (category);

update public.providers
set
  aliases = array['gemini', 'google', 'ai studio', 'aistudio', 'google ai', 'palm', 'nano banana'],
  category = array['llm', 'speech', 'image', 'video', 'embeddings']
where slug = 'google-gemini';

update public.providers
set
  aliases = array['chatgpt', 'gpt', 'whisper', 'dall-e', 'sora', 'o3', 'o4'],
  category = array['llm', 'speech', 'image', 'embeddings']
where slug = 'openai';

update public.providers
set
  aliases = array['sarvam ai', 'saaras', 'bulbul', 'sarvam-105b'],
  category = array['llm', 'speech', 'embeddings']
where slug = 'sarvam';

update public.providers
set
  aliases = array['nvidia', 'nim', 'ngc', 'nemotron', 'flux', 'build.nvidia.com'],
  category = array['llm', 'image', 'embeddings']
where slug = 'nvidia-nim';
