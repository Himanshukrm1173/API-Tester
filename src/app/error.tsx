"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-6 py-16 text-center">
      <AlertTriangle
        aria-hidden="true"
        className="size-10 text-destructive"
      />
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight">
          Something went wrong
        </h1>
        <p className="text-sm text-muted-foreground">
          An unexpected error occurred while rendering this page. No API keys
          or sensitive inputs were stored.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Button type="button" onClick={() => reset()} className="min-h-11 px-4">
          Try again
        </Button>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
