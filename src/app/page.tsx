import { Suspense } from "react";
import { ProviderSearch } from "@/components/provider-search";
import { createSupabaseAnonClient } from "@/lib/supabase/client";
import { listProvidersWithCounts } from "@/lib/supabase/queries";

async function ProviderCatalog() {
  const supabase = createSupabaseAnonClient();
  const providers = await listProvidersWithCounts(supabase);
  return <ProviderSearch initialProviders={providers} />;
}

function CatalogSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading provider catalog"
      className="space-y-6"
    >
      <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/40" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-52 animate-pulse rounded-xl border border-border bg-muted/30"
          />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl">
            Test AI &amp; API keys without storing them
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Pick a doc-verified provider below or test any HTTPS endpoint in Custom API mode.
          </p>
        </div>
        <a
          href="#catalog-heading"
          className="inline-flex h-10 w-fit shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Browse {28} providers
        </a>
      </section>

      <Suspense fallback={<CatalogSkeleton />}>
        <ProviderCatalog />
      </Suspense>
    </div>
  );
}
