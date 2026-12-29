# API Key Tester

[Open the live demo](https://api-tester-navy.vercel.app/) · [Custom API](https://api-tester-navy.vercel.app/custom) · [Privacy](https://api-tester-navy.vercel.app/privacy) · [Security policy](SECURITY.md) · [CI and tests](https://github.com/Himanshukrm1173/API-Tester/actions/workflows/ci.yml)

Check which operations your API key can run, inspect the response, and copy or download a JSON report. You can explore the public beta without signing in.

| Live directory · 29 December 2026 | Count |
| --- | ---: |
| Providers listed | 28 |
| Providers with selectable tests | 21 |
| Selectable tests | 69 |
| Directory-only listings | 7 |

These counts describe the controls available on the [live site](https://api-tester-navy.vercel.app/). Availability and pricing depend on the provider, model, region and account. The live catalog can differ from the [seed data](supabase/seed-data.ts).

## Try it without a key

1. Open the [provider directory](https://api-tester-navy.vercel.app/) and search by name or alias. Filter by category, offer type or status. A student subscription may exclude API access.
2. Open [Google Gemini](https://api-tester-navy.vercel.app/p/google-gemini) and choose **List models only**. Selecting an option does not send a request.
3. In [Custom API](https://api-tester-navy.vercel.app/custom), expand **Import from cURL** and paste the sample below. Importing fills the form and clears the original command. Stop here to avoid sending a request.

```sh
curl 'https://example.com/demo?mode=preview' -H 'X-Api-Key: DUMMY_ONLY'
```

## Running a test

- **Provider tests** support model discovery, text, reasoning, translation, embeddings, image and video understanding, transcription, speech synthesis, and image or video generation where configured. Some jobs require polling. Directory-only listings do not ask for a key.
- **Custom requests** support GET, POST, PUT, PATCH and DELETE over HTTPS on port 443. The server validates destinations, pins DNS results and does not follow redirects automatically. Cookies and multipart uploads are blocked.
- **Costs** depend on your account. Ordinary model discovery may use quota. Other tests ask for individual confirmation. Cancelling stops remaining tests. It cannot undo submitted requests or charges. Custom requests may modify remote data.
- **Results** show status, timing and response details. HTTP 401 or 403 indicates an access problem. HTTP 429 means rate limiting and leaves key validity unconfirmed. A successful custom HTTP response alone does not prove authentication.
- **Reports** share a [common export path](src/lib/report.ts) for clipboard and download. Large numeric vectors are summarized. Inspect reports for sensitive data before sharing.

## Credentials and abuse controls

Use a restricted, disposable key. The app holds form values in memory and forwards credentials through its server over HTTPS. Model discovery, fallbacks and polling can make multiple requests. The app does not keep key history in its database, browser storage or cookies.

Prefer authentication headers. Query values travel in outgoing URLs and may appear in destination logs. [Redaction](src/lib/security/redaction.ts) masks known credentials and sensitive fields. Arbitrary text, media and transformed secrets can escape detection. Read the [privacy disclosure](https://api-tester-navy.vercel.app/privacy) before running tests.

[Server checks](src/lib/test-engine/route-handler.ts) enforce same-origin requests, rate limits and confirmation for potentially billable tests. Every protected test and custom request needs fresh Cloudflare Turnstile verification in production. Missing or unavailable protection services block these calls. See the [capability policy](src/lib/test-engine/policy.ts) and [custom request handler](src/lib/custom/route-handler.ts).

## Local setup

The application uses Next.js 16, React, TypeScript, Tailwind CSS, Zod, Supabase, Upstash Redis and Cloudflare Turnstile.

Use Node.js 22 as in [CI](.github/workflows/ci.yml). Run these commands from a terminal.

```sh
git clone https://github.com/Himanshukrm1173/API-Tester.git
cd API-Tester
npm ci
cp .env.example .env.local
```

Configure [the environment variables](.env.example) for a separate development Supabase project. Apply the [SQL migrations](supabase/migrations) in order. Review the [seed script](scripts/seed.ts) before running it. It creates or updates database rows and uploads sample files.

```sh
npm run seed
npm run dev
```

Open [localhost](http://localhost:3000). Keep service-role keys, Redis tokens and the Turnstile secret on the server. Never commit local credentials.

## Verification and deployment

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The [regression suite](tests) uses fixtures and mock services. [Launch tests](tests/launch.test.ts) cover credential echoes, malformed JSON, report sanitization, confirmation, verification outages and directory-only entries. The build requires the public Supabase settings.

| Environment variable | Use |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Catalog reads with row-level security |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side private assets and trusted seeding only |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Verification widget on approved domains |
| `TURNSTILE_SECRET_KEY` | Server-side verification |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Distributed rate limiting |

Use the Next.js preset and repository root on [Vercel](https://vercel.com/new). Keep production secrets out of untrusted previews. The [optional keep-alive workflow](.github/workflows/supabase-keepalive.yml) uses the public Supabase URL and anonymous key from GitHub secrets.

After deployment, open the [liveness endpoint](https://api-tester-navy.vercel.app/api/health), [directory](https://api-tester-navy.vercel.app/), [custom form](https://api-tester-navy.vercel.app/custom) and [privacy page](https://api-tester-navy.vercel.app/privacy) in a signed-out browser. Liveness covers the route only. Check the catalog, verification widget and rate limits separately. Use dummy inputs for smoke tests.
