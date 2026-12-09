import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { CustomApiTester } from "@/components/custom-api-tester";

export const metadata: Metadata = {
  title: "Custom API Mode",
  description:
    "Test any HTTPS API endpoint with strict SSRF protection, DNS pinning, cURL import, and key redaction.",
};

async function CustomApiTesterWithParams({
  searchParams,
}: {
  searchParams: Promise<{ name?: string }>;
}) {
  const resolved = await searchParams;
  const initialName =
    typeof resolved?.name === "string" ? resolved.name : undefined;

  return (
    <CustomApiTester
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null}
      initialName={initialName}
    />
  );
}

export default function CustomApiPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string }>;
}) {
  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span>Back to all providers</span>
        </Link>
      </nav>

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-xl border border-border bg-muted/30" />
        }
      >
        <CustomApiTesterWithParams searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
