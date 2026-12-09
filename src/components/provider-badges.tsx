import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  HelpCircle,
  Info,
  KeyRound,
  MinusCircle,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { FreeOfferType, OfferStatus } from "@/lib/supabase/types";

export function FreeOfferBadge({ type }: { type: FreeOfferType }) {
  if (type === "api_access") {
    return (
      <Badge
        variant="outline"
        className="border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300"
      >
        <KeyRound aria-hidden="true" />
        <span>Free API Access</span>
      </Badge>
    );
  }

  if (type === "consumer_subscription") {
    return (
      <Badge
        variant="outline"
        className="border-amber-600/35 bg-amber-500/10 text-amber-900 dark:border-amber-400/35 dark:text-amber-300"
      >
        <CreditCard aria-hidden="true" />
        <span>Subscription Separate (No Free API)</span>
      </Badge>
    );
  }

  return (
    <Badge variant="secondary">
      <MinusCircle aria-hidden="true" />
      <span>No Free Offer</span>
    </Badge>
  );
}

export function OfferStatusBadge({ status }: { status: OfferStatus }) {
  switch (status) {
    case "active":
      return (
        <Badge
          variant="outline"
          className="border-sky-600/30 bg-sky-500/10 text-sky-900 dark:border-sky-400/30 dark:text-sky-300"
        >
          <CheckCircle2 aria-hidden="true" />
          <span>Offer: Active</span>
        </Badge>
      );
    case "conditional":
      return (
        <Badge
          variant="outline"
          className="border-amber-600/35 bg-amber-500/10 text-amber-900 dark:border-amber-400/35 dark:text-amber-300"
        >
          <Info aria-hidden="true" />
          <span>Offer: Conditional</span>
        </Badge>
      );
    case "paid_only":
      return (
        <Badge
          variant="outline"
          className="border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:text-rose-300"
        >
          <AlertTriangle aria-hidden="true" />
          <span>Paid API Only</span>
        </Badge>
      );
    case "expired":
      return (
        <Badge variant="secondary">
          <Clock aria-hidden="true" />
          <span>Offer: Expired</span>
        </Badge>
      );
    case "closed":
      return (
        <Badge
          variant="outline"
          className="border-rose-600/35 bg-rose-500/10 text-rose-900 dark:border-rose-400/35 dark:text-rose-300"
        >
          <XCircle aria-hidden="true" />
          <span>Offer: Closed</span>
        </Badge>
      );
    default:
      return (
        <Badge variant="secondary">
          <HelpCircle aria-hidden="true" />
          <span>Offer: Unknown</span>
        </Badge>
      );
  }
}

export function StaleVerificationBadge({
  lastVerified,
}: {
  lastVerified: string;
}) {
  return (
    <Badge
      variant="outline"
      title={`Last verified on ${lastVerified} (older than 90 days)`}
      className="border-amber-600/40 bg-amber-500/15 text-amber-950 dark:border-amber-400/40 dark:text-amber-200"
    >
      <AlertTriangle aria-hidden="true" />
      <span>Stale (&gt;90d)</span>
    </Badge>
  );
}
