# Security Policy

## API Key & Data Handling Guarantee

- **API keys are never stored.** Keys pasted into API Key Tester live exclusively in browser React state and are forwarded once over HTTPS in the outbound test request.
- Keys are never written to Postgres, Supabase Storage, `localStorage`, `sessionStorage`, cookies, URLs, server logs, or downloadable JSON reports.
- All responses, previews, and error messages pass through automatic secret redaction.

## Reporting a Vulnerability

If you discover a security vulnerability (such as an SSRF bypass, secret leak, CSP weakness, or rate-limit bypass):

1. **Do not** open a public GitHub issue with exploit details or sensitive tokens.
2. Report privately to the repository maintainer via GitHub Security Advisories (**Security -> Advisories -> Report a vulnerability** on the repository).
3. Include reproduction steps, affected files or endpoints, and potential impact. We will acknowledge receipt and work on a fix promptly.
