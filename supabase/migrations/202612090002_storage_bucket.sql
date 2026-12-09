-- Phase 1: Private storage bucket for server-fetched test assets
-- Decision: Keep bucket private (public = false) because test assets are fetched
-- server-side using SUPABASE_SERVICE_ROLE_KEY during API tests, preventing
-- anonymous hotlinking or storage egress abuse while keeping metadata readable
-- via public.test_assets.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'test-assets',
  'test-assets',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'audio/wav', 'audio/mpeg', 'video/mp4']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
