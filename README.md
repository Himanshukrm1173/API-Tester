# API Key Tester

A public, privacy-first web application to test AI and HTTP API keys against verified provider endpoints—without ever persisting API keys.

## What It Does

- **Provider Catalog (`/`)**: Search 28 doc-verified AI & API providers by name, alias, category (`llm`, `speech`, `image`, `video`, `embeddings`), free offer type (`Free API Access` vs `Student / Consumer Subscription`), and offer status (`active`, `closed`, `unknown`, `paid_only`), with stale-verification warnings (`>90` days) and a direct fallback to Custom API mode.
- **Built-in Provider Tester (`/p/[slug]`)**:
  - **Text & Model Discovery (Phase 2)**: Tests `list_models` and `text` endpoints, auto-selecting valid models from `list_models` and falling back cleanly when needed.
  - **File Inputs — Vision & Speech-to-Text (Phase 3)**: Fetches server-side sample image and audio assets from a private Supabase Storage bucket (`test-assets`), evaluates Vision descriptions and STT word-overlap against `expected_text`, and displays expected vs. received transcripts.
  - **Costly & Async Capabilities (Phase 4)**: Supports `embeddings`, `image_generation`, `tts`, and `video_generation` with explicit "may cost money" warnings, confirmation dialogs, stricter per-IP rate limits, Cloudflare Turnstile verification, magic-byte validation, and `start` + `poll` (`/api/test/status`) async job handling.
- **Custom API Mode (`/custom`)**: Test any HTTPS API endpoint with cURL import, method/headers/query/body controls, strict SSRF protection (HTTPS + port 443 only, DNS resolution + IP pinning, no automatic redirects, smuggling header blocks), and downloadable redacted JSON reports.

## Privacy & Security Architecture

- **Zero Key Persistence**: API keys live only in browser React state and the single outbound server-side fetch. Never stored in Postgres, `localStorage`, `sessionStorage`, cookies, URLs, logs, or downloadable reports.
- **Automatic Redaction**: API keys, substrings, and sensitive response headers (`authorization`, `x-api-key`, `set-cookie`, etc.) are scrubbed from all responses, previews, and errors.
- **Database-Driven Endpoints & Host Allowlists**: Provider endpoints, request templates, and `allowed_hosts` live in Supabase (`providers` and `capabilities` tables, public read-only via RLS). Clients never supply URLs for built-in providers.
- **Abuse Controls**: Same-origin checks (`Origin` / `Sec-Fetch-Site`), trustworthy client IP extraction (`x-vercel-forwarded-for` / `x-real-ip`), Upstash Redis rate limiting (with per-instance in-memory fallback in local dev), Cloudflare Turnstile for costly and custom tests, request/response size caps, and strict timeouts.

## Tech Stack

- **Framework**: Next.js 16 (App Router, TypeScript)
- **UI**: Tailwind CSS v4, shadcn/ui, Lucide icons
- **Validation**: Zod
- **Database & Storage**: Supabase (Postgres + RLS + private Storage bucket)
- **Rate Limiting & Bot Protection**: Upstash Redis, Cloudflare Turnstile
- **Deployment Target**: Vercel

## Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env.local` and fill in your values (never commit `.env.local`):

   ```bash
   cp .env.example .env.local
   ```

   Environment variables used by the app (names only):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side seed & private asset fetch only)
   - `UPSTASH_REDIS_REST_URL` (optional in local dev; required for distributed rate limiting in production)
   - `UPSTASH_REDIS_REST_TOKEN` (optional in local dev)
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (optional in local dev; enables Turnstile widget)
   - `TURNSTILE_SECRET_KEY` (optional in local dev; enforces server-side Turnstile verification)

3. **Apply Supabase migrations & seed data**

   Run the SQL migrations in `supabase/migrations/` against your Supabase project, then run:

   ```bash
   npm run seed
   ```

4. **Run locally & verify**

   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   npm run dev
   ```

## Roadmap

- **Phase 1**: Foundation (Next.js, Supabase schema, RLS, initial seed, provider search) — Complete
- **Phase 2**: Text test engine (`list_models`, `text`, redaction, status mapping, rate limiting) — Complete
- **Phase 3**: File tests (Vision, STT with private Supabase assets, transcript matching) — Complete
- **Phase 4**: Costly & async tests (Embeddings, Image, TTS, Video start+poll, Turnstile) — Complete
- **Phase 5**: Custom API mode (cURL import, SSRF guard with DNS pinning, secret redaction) — Complete
- **Phase 6**: Expanded Provider Catalog (28 verified providers, alias/typo search, filters, stale warnings) — Complete
- **Phase 7**: Hardening and launch — Planned
