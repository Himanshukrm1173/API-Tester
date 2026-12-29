# Security Policy

[Live demo](https://api-tester-navy.vercel.app/) · [Privacy and key handling](https://api-tester-navy.vercel.app/privacy) · [Regression tests](tests/launch.test.ts)

## API key handling

The application forwards credentials over HTTPS without keeping a key history. Discovery, fallback requests and polling can reuse the key. The app does not intentionally persist keys in the database, browser storage or cookies. Destination URLs can include user-selected query values. Prefer authorization headers to avoid exposing secrets in URL logs.

Review all previews, errors and reports before sharing. Redaction covers known fields and common credential formats. It cannot reliably identify arbitrary secrets in user text, media or transformed data. Use disposable, restricted keys. Revoke any credentials accidentally shared.

## Reporting a Vulnerability

If you discover a security vulnerability (such as an SSRF bypass, secret leak, CSP weakness, or rate-limit bypass):

1. **Do not** open a public GitHub issue with exploit details or sensitive tokens.
2. Report privately to the repository maintainer via GitHub Security Advisories (**Security -> Advisories -> Report a vulnerability** on the repository).
3. Include reproduction steps, affected files or endpoints, and potential impact. We will acknowledge receipt and work on a fix promptly.
