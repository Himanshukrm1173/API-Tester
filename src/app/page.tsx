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
    <div className="space-y-8">
      <section className="space-y-3">
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
          AI Provider Capability Catalog
        </p>
        <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
          Inspect verified API capabilities before testing your key
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
          Browse supported providers, check whether free API access is offered
          separately from consumer chat subscriptions, and inspect doc-verified
          endpoints. Live API key testing will be enabled in Phase 2.
        </p>
      </section>

      <Suspense fallback={<CatalogSkeleton />}>
        <ProviderCatalog />
      </Suspense>
    </div>
  );
}
