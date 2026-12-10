import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertCircle, ArrowLeft, ExternalLink } from "lucide-react";
import {
  FreeOfferBadge,
  OfferStatusBadge,
  StaleVerificationBadge,
} from "@/components/provider-badges";
import { isProviderStale } from "@/lib/supabase/queries";
import { ProviderTester } from "@/components/provider-tester";
import { Separator } from "@/components/ui/separator";
import { createSupabaseAnonClient } from "@/lib/supabase/client";
import {
  getProviderWithCapabilitiesBySlug,
  listPublicSampleAssets,
  listSamplePrompts,
} from "@/lib/supabase/queries";

interface ProviderPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ProviderPageProps): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createSupabaseAnonClient();
  const data = await getProviderWithCapabilitiesBySlug(supabase, slug);

  if (!data) {
    return {
      title: "Provider Not Found",
    };
  }

  return {
    title: data.provider.name,
    description: `${data.provider.name} API key tester, official endpoints, free offer status, and capability checklist.`,
  };
}

async function ProviderDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  const { slug } = await paramsPromise;
  const supabase = createSupabaseAnonClient();
  const [data, samplePrompts, sampleAssets] = await Promise.all([
    getProviderWithCapabilitiesBySlug(supabase, slug),
    listSamplePrompts(supabase),
    listPublicSampleAssets(supabase),
  ]);

  if (!data) {
    notFound();
  }

  const { provider, capabilities } = data;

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

      <section
        aria-labelledby="provider-title"
        className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-7"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <h1
              id="provider-title"
              className="text-2xl font-bold tracking-tight sm:text-3xl"
            >
              {provider.name}
            </h1>
            <p className="break-all font-mono text-xs text-muted-foreground sm:text-sm">
              {provider.base_url}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <FreeOfferBadge type={provider.free_offer_type} />
            <OfferStatusBadge status={provider.offer_status} />
            {isProviderStale(provider.last_verified) && (
              <StaleVerificationBadge lastVerified={provider.last_verified} />
            )}
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
          {provider.free_offer_note}
        </p>

        {provider.free_offer_type === "consumer_subscription" && (
          <div
            role="note"
            className="flex items-start gap-3 rounded-lg border border-amber-600/30 bg-amber-500/10 p-4 text-sm text-amber-950 dark:border-amber-400/30 dark:text-amber-200"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <p>
              <strong>Important distinction:</strong> Consumer chat
              subscriptions (e.g., ChatGPT Free / Plus) do not include an API
              key or developer token quota. API requests use separate developer
              platform billing.
            </p>
          </div>
        )}

        <Separator />

        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <dt className="text-xs font-medium text-muted-foreground uppercase">
              Auth Mechanism
            </dt>
            <dd className="min-w-0 break-words font-mono text-xs sm:text-sm">
              <span>{provider.auth_type}</span>
              {provider.auth_header_name && (
                <span className="block text-muted-foreground sm:inline sm:ml-1">
                  ({provider.auth_header_name})
                </span>
              )}
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="text-xs font-medium text-muted-foreground uppercase">
              Last Verified
            </dt>
            <dd>
              <time dateTime={provider.last_verified}>
                {provider.last_verified}
              </time>
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="text-xs font-medium text-muted-foreground uppercase">
              Official API Docs
            </dt>
            <dd>
              <a
                href={provider.docs_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span>Open docs</span>
                <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="text-xs font-medium text-muted-foreground uppercase">
              Offer Source
            </dt>
            <dd>
              <a
                href={provider.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span>Verify pricing source</span>
                <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <ProviderTester
        provider={provider}
        capabilities={capabilities}
        samplePrompts={samplePrompts}
        sampleAssets={sampleAssets}
        turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null}
      />
    </div>
  );
}

function ProviderDetailSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading provider details"
      className="space-y-6"
    >
      <div className="h-6 w-40 animate-pulse rounded bg-muted/40" />
      <div className="h-56 animate-pulse rounded-xl border border-border bg-muted/30" />
      <div className="h-80 animate-pulse rounded-xl border border-border bg-muted/30" />
    </div>
  );
}

export default function ProviderPage({ params }: ProviderPageProps) {
  return (
    <Suspense fallback={<ProviderDetailSkeleton />}>
      <ProviderDetailContent paramsPromise={params} />
    </Suspense>
  );
}
