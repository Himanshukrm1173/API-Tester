import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ProviderNotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
      <SearchX aria-hidden="true" className="size-10 text-muted-foreground" />
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          Provider not found
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">
          That provider slug is not in the catalog. Return to the directory to
          browse verified providers.
        </p>
      </div>
      <Button
        variant="outline"
        className="min-h-11"
        render={<Link href="/" />}
      >
        <ArrowLeft aria-hidden="true" />
        <span>Back to providers</span>
      </Button>
    </div>
  );
}
