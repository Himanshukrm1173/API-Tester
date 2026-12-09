import test from "node:test";
import assert from "node:assert/strict";
import {
  filterProviders,
  isProviderStale,
  matchesProviderSearch,
  STALE_VERIFICATION_DAYS,
} from "../src/lib/supabase/queries";
import type { ProviderWithCapabilityCount } from "../src/lib/supabase/types";
import { CAPABILITIES_SEED, PROVIDERS_SEED } from "../supabase/seed-data";

function toCatalogRow(
  seed: (typeof PROVIDERS_SEED)[number],
  idx: number,
): ProviderWithCapabilityCount {
  return {
    id: `00000000-0000-4000-8000-${String(idx).padStart(12, "0")}`,
    slug: seed.slug,
    name: seed.name,
    base_url: seed.base_url,
    allowed_hosts: seed.allowed_hosts,
    aliases: seed.aliases,
    category: seed.category,
    auth_type: seed.auth_type,
    auth_header_name: seed.auth_header_name,
    docs_url: seed.docs_url,
    free_offer_type: seed.free_offer_type,
    free_offer_note: seed.free_offer_note,
    offer_status: seed.offer_status,
    source_url: seed.source_url,
    last_verified: seed.last_verified,
    created_at: "2026-12-10T00:00:00Z",
    capability_count: CAPABILITIES_SEED.filter(
      (c) => c.provider_slug === seed.slug,
    ).length,
  };
}

const CATALOG_ROWS = PROVIDERS_SEED.map((p, idx) => toCatalogRow(p, idx));

test("Phase 6: search matches name, slug, alias, partial text, and minor typos", () => {
  const anthropic = CATALOG_ROWS.find((p) => p.slug === "anthropic")!;
  const gemini = CATALOG_ROWS.find((p) => p.slug === "google-gemini")!;
  const groq = CATALOG_ROWS.find((p) => p.slug === "groq")!;
  const eleven = CATALOG_ROWS.find((p) => p.slug === "elevenlabs")!;

  assert.equal(matchesProviderSearch(anthropic, "Anthropic"), true);
  assert.equal(matchesProviderSearch(anthropic, "claude"), true); // alias
  assert.equal(matchesProviderSearch(eleven, "11labs"), true); // alias
  assert.equal(matchesProviderSearch(gemini, "gem"), true); // partial
  assert.equal(matchesProviderSearch(groq, "groqq"), true); // 1-char typo
  assert.equal(matchesProviderSearch(gemini, "gemni"), true); // 1-char typo
  assert.equal(matchesProviderSearch(groq, "nonexistent-xyz"), false);
});

test("Phase 6: filterProviders supports offerType, category, and offerStatus combinations", () => {
  const freeSpeech = filterProviders(CATALOG_ROWS, {
    offerType: "api_access",
    category: "speech",
    offerStatus: "active",
  });
  assert.ok(freeSpeech.length >= 4);
  assert.ok(freeSpeech.some((p) => p.slug === "groq"));
  assert.ok(freeSpeech.some((p) => p.slug === "elevenlabs"));
  assert.ok(freeSpeech.every((p) => p.free_offer_type === "api_access"));
  assert.ok(freeSpeech.every((p) => p.offer_status === "active"));
  assert.ok(freeSpeech.every((p) => p.category.includes("speech")));

  const consumerOffers = filterProviders(CATALOG_ROWS, {
    offerType: "consumer_subscription",
  });
  assert.ok(consumerOffers.some((p) => p.slug === "openai"));
  assert.ok(consumerOffers.some((p) => p.slug === "github-copilot"));
  assert.ok(
    consumerOffers.every(
      (p) => p.free_offer_type === "consumer_subscription",
    ),
  );

  const closedOffers = filterProviders(CATALOG_ROWS, {
    offerStatus: "closed",
  });
  assert.ok(closedOffers.some((p) => p.slug === "github-models"));
  assert.ok(closedOffers.some((p) => p.slug === "anthropic"));
  assert.ok(closedOffers.every((p) => p.offer_status === "closed"));
});

test("Phase 6: isProviderStale flags records older than 90 days", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  assert.equal(STALE_VERIFICATION_DAYS, 90);
  assert.equal(isProviderStale("2026-12-09", now), false);
  assert.equal(isProviderStale("2026-09-12", now), false); // 89 days
  assert.equal(isProviderStale("2026-09-10", now), true); // 91 days
});

test("Phase 6: catalog seed data passes strict official-docs & integrity validation", () => {
  assert.ok(
    PROVIDERS_SEED.length >= 20 && PROVIDERS_SEED.length <= 35,
    `Expected 20-35 providers, got ${PROVIDERS_SEED.length}`,
  );

  const slugs = new Set<string>();
  for (const p of PROVIDERS_SEED) {
    assert.ok(!slugs.has(p.slug), `Duplicate provider slug: ${p.slug}`);
    slugs.add(p.slug);

    // Valid HTTPS URLs
    const baseUrl = new URL(p.base_url);
    assert.equal(baseUrl.protocol, "https:", `${p.slug} base_url must be HTTPS`);
    const docsUrl = new URL(p.docs_url);
    assert.equal(docsUrl.protocol, "https:", `${p.slug} docs_url must be HTTPS`);
    const sourceUrl = new URL(p.source_url);
    assert.equal(
      sourceUrl.protocol,
      "https:",
      `${p.slug} source_url must be HTTPS`,
    );

    // Valid ISO date
    assert.match(p.last_verified, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Number.isFinite(Date.parse(p.last_verified)));

    // Allowed hosts includes base_url hostname
    assert.ok(p.allowed_hosts.includes(baseUrl.hostname));

    // Active offer requires source_url
    if (p.offer_status === "active") {
      assert.ok(p.source_url.trim().length > 0);
    }

    // Consumer subscriptions must never be marked api_access
    if (
      p.slug === "openai" ||
      p.slug === "github-copilot"
    ) {
      assert.equal(p.free_offer_type, "consumer_subscription");
    }
  }

  for (const cap of CAPABILITIES_SEED) {
    assert.ok(
      slugs.has(cap.provider_slug),
      `Unknown provider_slug in capability: ${cap.provider_slug}`,
    );
    if (cap.method === null || cap.path === null) {
      assert.equal(cap.method, null);
      assert.equal(cap.path, null);
      assert.ok(
        cap.confirmation_note && cap.confirmation_note.trim().length > 0,
        `${cap.provider_slug}.${cap.key} with null endpoint needs confirmation_note`,
      );
    } else {
      assert.ok(cap.path.startsWith("/"), `${cap.provider_slug}.${cap.key} path must start with /`);
      assert.ok(
        cap.source_url && cap.source_url.startsWith("https://"),
        `${cap.provider_slug}.${cap.key} needs HTTPS source_url`,
      );
    }
  }
});
