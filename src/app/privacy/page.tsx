import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy & Data Handling",
  description:
    "Plain-language explanation of how API Key Tester handles API keys, logs, rate limiting, and third-party services.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <nav aria-label="Breadcrumb">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span>Back to provider directory</span>
        </Link>
      </nav>

      <header className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
          <ShieldCheck
            aria-hidden="true"
            className="size-3.5 text-emerald-600 dark:text-emerald-400"
          />
          <span>Privacy-First Architecture</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">
          Privacy &amp; Key Handling
        </h1>
        <p className="text-base text-muted-foreground">
          How API keys, test requests, and operational metadata are handled
          when you run capability checks.
        </p>
      </header>

      <section className="space-y-3 rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold">1. What happens to your API key</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            <strong>Memory only:</strong> Your API key stays strictly in
            browser React state and is sent over HTTPS in the single test
            request to our server route, which forwards it once to the selected
            provider.
          </li>
          <li>
            <strong>Never stored:</strong> We never write API keys to
            Postgres, Supabase Storage,{" "}
            <code className="font-mono text-xs">localStorage</code>,{" "}
            <code className="font-mono text-xs">sessionStorage</code>, cookies,
            or URLs.
          </li>
          <li>
            <strong>Automatic redaction:</strong> Your key (and substrings of
            it) plus sensitive headers such as{" "}
            <code className="font-mono text-xs">Authorization</code> and{" "}
            <code className="font-mono text-xs">x-api-key</code> are scrubbed
            from all response previews, raw JSON outputs, downloadable reports,
            and error messages.
          </li>
          <li>
            <strong>Recommendation:</strong> Always use a key you can easily
            rotate. Running tests against live providers may consume your free
            quota or paid credits.
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold">2. What is logged</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          API routes (<code className="font-mono text-xs">/api/test</code>,{" "}
          <code className="font-mono text-xs">/api/test/status</code>, and{" "}
          <code className="font-mono text-xs">/api/custom</code>) do{" "}
          <strong>not</strong> log request bodies, headers, query strings, API
          keys, or provider responses. Standard hosting infrastructure may
          record basic HTTP request metadata (method, path, status code, and
          timing).
        </p>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold">3. Third-party services used</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            <strong>Vercel:</strong> Hosts the Next.js application and API
            routes.
          </li>
          <li>
            <strong>Supabase:</strong> Stores the read-only provider catalog,
            sample prompts, and private sample test assets (never user keys or
            test results).
          </li>
          <li>
            <strong>Upstash Redis:</strong> Enforces per-IP and global rate
            limits to prevent abuse.
          </li>
          <li>
            <strong>Cloudflare Turnstile:</strong> Protects costly capabilities
            and Custom API mode from automated abuse.
          </li>
          <li>
            <strong>Selected API Provider:</strong> Receives the single outbound
            test request with your key when you click Run.
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-muted/30 p-6">
        <h2 className="text-base font-semibold">4. Provider offer disclaimer</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Provider free-tier offers, credit amounts, rate limits, and endpoint
          support are verified against official documentation as of each
          provider&apos;s{" "}
          <code className="font-mono text-xs">last_verified</code> date and may
          change without notice.
        </p>
      </section>
    </div>
  );
}
