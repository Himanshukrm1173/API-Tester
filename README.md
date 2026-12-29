# API Key Tester

**Live demo:** https://api-tester-navy.vercel.app

A public beta for testing AI and HTTP endpoints. The directory distinguishes selectable tests from informational listings. Selectable means configured, not a guarantee of provider availability or free usage.

## What It Does

- **Provider Catalog (`/`)**: Search 28 doc-verified AI & API providers by name, alias, category (`llm`, `speech`, `image`, `video`, `embeddings`), free offer type (`Free API Access` vs `Student / Consumer Subscription`), and offer status (`active`, `closed`, `unknown`, `paid_only`), with stale-verification warnings (`>90` days) and a direct fallback to Custom API mode.
- **Built-in Provider Tester (`/p/[slug]`)**:
  - **Text & Model Discovery (Phase 2)**: Tests `list_models` and `text` endpoints, auto-selecting valid models from `list_models` and falling back cleanly when needed.
  - **File Inputs — Vision & Speech-to-Text (Phase 3)**: Fetches server-side sample image and audio assets from a private Supabase Storage bucket (`test-assets`), evaluates Vision descriptions and STT word-overlap against `expected_text`, and displays expected vs. received transcripts.
  - **Costly & Async Capabilities (Phase 4)**: Supports `embeddings`, `image_generation`, `tts`, and `video_generation` with explicit "may cost money" warnings, confirmation dialogs, stricter per-IP rate limits, Cloudflare Turnstile verification, magic-byte validation, and `start` + `poll` (`/api/test/status`) async job handling.
- **Custom API Mode (`/custom`)**: Test any HTTPS API endpoint with cURL import, method/headers/query/body controls, strict SSRF protection (HTTPS + port 443 only, DNS resolution + IP pinning, no automatic redirects, smuggling header blocks), and downloadable redacted JSON reports.

## Privacy & Security Architecture

- **Credential handling** — The form holds credentials in memory and sends them over HTTPS to the application server. It can make several provider requests for discovery, fallbacks and polling. The app does not keep key history in its database, browser storage or cookies. Custom query authentication places credentials in the outgoing URL, where destination logs may record them. Prefer headers.
- **Redaction** — Known credentials and sensitive fields are masked in results. Review all outputs before sharing. Arbitrary text and transformed secrets may escape detection.
- **Consent** — Only ordinary model discovery can run without a separate confirmation. Other tests and custom requests require `costConfirmed: true`. Each protected test uses a separate Turnstile challenge. Cancelling stops remaining tests, without reversing earlier calls. Even discovery can count against provider quotas.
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
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (optional in local dev, required in production for protected tests)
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
- **Phase 7**: Hardening & Launch Prep (fail-closed production controls, `/privacy`, `/api/health`, CI, Dependabot, security review) — Complete

## Vercel Deployment & Smoke Test Checklist

### 1. Import Repository
1. Go to [vercel.com/new](https://vercel.com/new) and import `Himanshukrm1173/API-Tester`.
2. Leave Framework Preset as **Next.js** and Root Directory as `./`.

### 2. Configure Environment Variables (Names Only)

| Variable Name | Scope | Exposure Rule |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview | Safe for `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production, Preview | Safe for `NEXT_PUBLIC_` (read-only RLS enforced) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Production, Preview | Safe for `NEXT_PUBLIC_` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Production-only** (never Preview if untrusted PRs) | **NEVER** prefix `NEXT_PUBLIC_` |
| `UPSTASH_REDIS_REST_URL` | **Production-only** | **NEVER** prefix `NEXT_PUBLIC_` |
| `UPSTASH_REDIS_REST_TOKEN` | **Production-only** | **NEVER** prefix `NEXT_PUBLIC_` |
| `TURNSTILE_SECRET_KEY` | **Production-only** | **NEVER** prefix `NEXT_PUBLIC_` |

> **Fail-Closed Production Rule:** In `NODE_ENV=production`, if Upstash Redis (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) or Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`) are missing or unreachable, costly capabilities and `/api/custom` return **HTTP 503** rather than bypassing protection.

### 3. Optional Supabase Keep-Alive
Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as GitHub repository secrets so `.github/workflows/supabase-keepalive.yml` pings `providers` twice weekly.

### 4. Post-Deploy Smoke Test Checklist
1. `GET /api/health` returns `200` `{ "ok": true, "status": "healthy", "scope": "liveness" }` with `Cache-Control: no-store`.
   This checks route liveness only. Check Supabase, Upstash and Turnstile separately.
2. `GET /` loads the provider catalog with search and filter controls.
3. `GET /privacy` renders key-handling and third-party disclosures cleanly.
4. `POST /api/test` with an enabled list_models endpoint + dummy key returns `NO_ACCESS` (401/403 from provider) with the dummy key redacted from `rawResponseRedacted`.
5. `POST /api/custom` with `costConfirmed: true` and a disallowed destination in a local fixture is rejected (`400` SSRF guard), and without a Turnstile token in production is rejected (`400`).
6. Inspect response headers on `/` and `/api/health` to confirm `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store` on `/api/*`.
