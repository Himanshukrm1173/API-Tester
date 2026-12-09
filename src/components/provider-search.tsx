"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, RotateCcw, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  FreeOfferBadge,
  OfferStatusBadge,
  StaleVerificationBadge,
} from "@/components/provider-badges";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  isProviderStale,
  listProvidersWithCounts,
} from "@/lib/supabase/queries";
import type {
  FreeOfferType,
  OfferStatus,
  ProviderWithCapabilityCount,
} from "@/lib/supabase/types";

interface ProviderSearchProps {
  initialProviders: ProviderWithCapabilityCount[];
}

const OFFER_TYPE_FILTERS: Array<{ value: FreeOfferType | "all"; label: string }> = [
  { value: "all", label: "All offer types" },
  { value: "api_access", label: "Free API Access" },
  { value: "consumer_subscription", label: "Student / Consumer Subscription" },
  { value: "none", label: "No Free Offer" },
];

const CATEGORY_FILTERS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All categories" },
  { value: "llm", label: "LLM & Text" },
  { value: "speech", label: "Speech (STT / TTS)" },
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
  { value: "embeddings", label: "Embeddings" },
];

const OFFER_STATUS_FILTERS: Array<{ value: OfferStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "closed", label: "Closed / Retired" },
  { value: "unknown", label: "Unknown" },
  { value: "paid_only", label: "Paid Only" },
];

export function ProviderSearch({ initialProviders }: ProviderSearchProps) {
  const searchInputId = useId();
  const offerFilterId = useId();
  const categoryFilterId = useId();
  const statusFilterId = useId();
  const helpTextId = useId();
  const [query, setQuery] = useState("");
  const [offerType, setOfferType] = useState<FreeOfferType | "all">("all");
  const [category, setCategory] = useState<string>("all");
  const [offerStatus, setOfferStatus] = useState<OfferStatus | "all">("all");
  const [providers, setProviders] =
    useState<ProviderWithCapabilityCount[]>(initialProviders);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const isFirstMount = useRef(true);
  const requestSeq = useRef(0);

  const hasActiveFilters =
    query.trim().length > 0 ||
    offerType !== "all" ||
    category !== "all" ||
    offerStatus !== "all";

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    const seq = ++requestSeq.current;
    const trimmed = query.trim();

    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setErrorMessage(null);
      try {
        const client = getSupabaseBrowserClient();
        const rows = await listProvidersWithCounts(client, {
          searchTerm: trimmed,
          offerType,
          category,
          offerStatus,
        });
        if (seq !== requestSeq.current) return;
        setProviders(rows);
        setStatusAnnouncement(
          trimmed
            ? `Showing ${rows.length} provider${rows.length === 1 ? "" : "s"} matching "${trimmed}".`
            : `Showing ${rows.length} provider${rows.length === 1 ? "" : "s"}.`,
        );
      } catch (err) {
        if (seq !== requestSeq.current) return;
        const message =
          err instanceof Error ? err.message : "Failed to search providers.";
        setErrorMessage(message);
        setStatusAnnouncement(`Search error: ${message}`);
      } finally {
        if (seq === requestSeq.current) {
          setIsSearching(false);
        }
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, offerType, category, offerStatus]);

  function handleClear() {
    setQuery("");
    setOfferType("all");
    setCategory("all");
    setOfferStatus("all");
  }

  return (
    <section aria-labelledby="catalog-heading" className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-1">
          <h2
            id="catalog-heading"
            className="text-lg font-semibold tracking-tight"
          >
            Provider Directory
          </h2>
          <p id={helpTextId} className="text-sm text-muted-foreground">
            Search verified AI &amp; API providers by name, alias, category, or
            free offer status.
          </p>
        </div>

        <search>
          <form
            onSubmit={(e) => e.preventDefault()}
            className="space-y-3"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor={searchInputId} className="visually-hidden">
                Search API providers
              </label>
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id={searchInputId}
                  name="q"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search providers (e.g., Groq, Gemini, Claude, Cohere, ElevenLabs)..."
                  aria-describedby={helpTextId}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  className="min-h-12 pr-10 pl-9 text-base"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <SlidersHorizontal aria-hidden="true" className="size-3.5" />
                Filters:
              </span>

              <label htmlFor={offerFilterId} className="visually-hidden">
                Filter by offer type
              </label>
              <select
                id={offerFilterId}
                value={offerType}
                onChange={(e) =>
                  setOfferType(e.target.value as FreeOfferType | "all")
                }
                className="min-h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {OFFER_TYPE_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <label htmlFor={categoryFilterId} className="visually-hidden">
                Filter by category
              </label>
              <select
                id={categoryFilterId}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {CATEGORY_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <label htmlFor={statusFilterId} className="visually-hidden">
                Filter by offer status
              </label>
              <select
                id={statusFilterId}
                value={offerStatus}
                onChange={(e) =>
                  setOfferStatus(e.target.value as OfferStatus | "all")
                }
                className="min-h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {OFFER_STATUS_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClear}
                  className="h-9 px-2.5 text-xs"
                >
                  <RotateCcw aria-hidden="true" className="mr-1 size-3.5" />
                  Reset
                </Button>
              )}
            </div>
          </form>
        </search>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <p role="status" aria-live="polite" className="min-h-4">
            {isSearching
              ? "Querying Supabase catalog..."
              : statusAnnouncement ||
                `Showing ${providers.length} verified provider${providers.length === 1 ? "" : "s"}.`}
          </p>
          <span>Read-only catalog via Supabase anon client</span>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          Unable to query providers: {errorMessage}
        </div>
      )}

      {providers.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
          <SearchX
            aria-hidden="true"
            className="size-10 text-muted-foreground"
          />
          <div className="space-y-1">
            <h3 className="text-base font-medium">No matching providers</h3>
            <p className="max-w-md text-sm text-muted-foreground">
              {query.trim().length > 0
                ? `No catalog providers matched "${query.trim()}". You can test it directly in Custom API mode.`
                : "No providers matched the selected filters."}
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <Link
              href={
                query.trim().length > 0
                  ? `/custom?name=${encodeURIComponent(query.trim())}`
                  : "/custom"
              }
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {query.trim().length > 0
                ? `Test "${query.trim()}" as a custom API`
                : "Test it as a custom API"}
            </Link>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClear}
                className="min-h-11 px-4"
              >
                Clear search &amp; filters
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">
          {providers.map((provider) => {
            const stale = isProviderStale(provider.last_verified);
            return (
              <Link
                key={provider.id}
                href={`/p/${provider.slug}`}
                className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <article className="flex h-full flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors group-hover:border-foreground/30 group-hover:bg-muted/20">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <h3 className="truncate text-base font-semibold tracking-tight text-foreground">
                          {provider.name}
                        </h3>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {provider.base_url}
                        </p>
                      </div>
                      <ArrowRight
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <FreeOfferBadge type={provider.free_offer_type} />
                      <OfferStatusBadge status={provider.offer_status} />
                      {stale && (
                        <StaleVerificationBadge
                          lastVerified={provider.last_verified}
                        />
                      )}
                    </div>

                    {provider.category.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {provider.category.map((cat) => (
                          <Badge
                            key={cat}
                            variant="outline"
                            className="px-1.5 py-0 text-[10px] font-normal uppercase text-muted-foreground"
                          >
                            {cat}
                          </Badge>
                        ))}
                      </div>
                    )}

                    <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                      {provider.free_offer_note}
                    </p>
                  </div>

                  <footer className="flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                    <span>
                      {provider.capability_count} capabilit
                      {provider.capability_count === 1 ? "y" : "ies"}
                    </span>
                    <span>
                      Verified{" "}
                      <time dateTime={provider.last_verified}>
                        {provider.last_verified}
                      </time>
                    </span>
                  </footer>
                </article>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
